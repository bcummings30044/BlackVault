import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cloudflare } from "./configure-staging-access.mjs";

const workerName = "black-vault-staging-target";
const id = /^(?:[a-f0-9]{32}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i;
const aud = /^[a-f0-9]{64}$/i;
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const normalize = (value) => value?.replace(/^https:\/\//, "").replace(/\/$/, "");

function exact(items, description) {
  if (items.length !== 1) throw new Error(`Expected exactly one ${description}; found ${items.length}.`);
  return items[0];
}

function accessApp(apps, destination) {
  const list = apps.filter((app) => app.type === "self_hosted" &&
    [app.domain, ...(app.destinations ?? []).map(({ uri }) => uri)].some((uri) =>
      normalize(uri) === destination
    ));
  const app = exact(list, `Access application for ${destination}`);
  if (!id.test(app.id ?? "") || !aud.test(app.aud ?? "") ||
      (app.destinations ?? []).some(({ overrides }) => overrides?.length)) {
    throw new Error(`Check the Access configuration for ${destination}.`);
  }
  return app;
}

function onePolicy(app, action) {
  const policy = exact(app.policies ?? [], `policy for ${app.domain}`);
  if (policy.decision !== action || !id.test(policy.id ?? "")) {
    throw new Error(`Check the Access policy for ${app.domain}.`);
  }
  return policy;
}

function operatorEmail(policy, requested) {
  const emails = new Set((policy.include ?? []).flatMap((rule) => {
    const email = rule.email?.email?.trim().toLowerCase();
    return email && /^[^\s,@]+@[^\s,@]+$/.test(email) ? [email] : [];
  }));
  const email = typeof requested === "string" ? requested.trim().toLowerCase() : "";
  if (email) {
    if (emails.has(email)) return email;
    throw new Error("The requested operator email must match an explicit Email Include rule on the staging Access policy.");
  }
  if (emails.size !== 1) {
    throw new Error("Supply operatorEmail for the one operator you want Black Vault to authorize.");
  }
  return emails.values().next().value;
}

export async function buildStagingConfiguration(access, workers, settings) {
  const { account, adminHost, targetHost, applicationTokenId } = settings;
  const stagingZone = adminHost?.match(/^blackvault-admin-staging\.([a-z0-9.-]+)$/i)?.[1];
  if (!/^[a-f0-9]{32}$/i.test(account ?? "") || !stagingZone ||
      targetHost !== `blackvault-target-staging.${stagingZone}`) {
    throw new Error("Supply the Cloudflare account ID and the two exact Black Vault staging hostnames.");
  }
  if (applicationTokenId && !id.test(applicationTokenId)) {
    throw new Error("Supply the application service token UUID, which is different from its Client ID.");
  }
  const [apps, scripts] = await Promise.all([
    access.list("/access/apps"), workers.list("/workers/workers"),
  ]);
  const [admin, metadata, target] = await Promise.all(
    [adminHost, `${adminHost}/metadata`, targetHost].map((host) =>
      access.request(`/access/apps/${accessApp(apps, host).id}`)
    )
  );
  const operatorPolicy = onePolicy(admin, "allow");
  const metadataPolicy = onePolicy(metadata, "non_identity");
  const targetPolicy = onePolicy(target, "non_identity");
  const [operatorRule, metadataRule, targetRule] = await Promise.all(
    [operatorPolicy.id, metadataPolicy.id, targetPolicy.id].map((key) => access.request(`/access/policies/${key}`))
  );
  const operator = operatorEmail(operatorRule, settings.operatorEmail);
  const metadataTokenId = exact(metadataRule.include ?? [], "metadata Include rule").service_token?.token_id;
  const targetTokenIds = (targetRule.include ?? []).map((rule) => rule.service_token?.token_id);
  if (!operator || ![admin.aud, metadata.aud, target.aud].every((value) => aud.test(value ?? "")) ||
      !id.test(metadataTokenId ?? "") || targetRule.app_count !== 1 ||
      targetTokenIds.length === 0 || targetTokenIds.some((tokenId) => !id.test(tokenId ?? "")) ||
      targetRule.require?.length || targetRule.exclude?.length ||
      targetTokenIds.includes(metadataTokenId) || applicationTokenId === metadataTokenId ||
      new Set([admin.aud, metadata.aud, target.aud]).size !== 3) {
    throw new Error("Review the operator, dashboard and dedicated target policies before deployment.");
  }
  const worker = exact(scripts.filter(({ name }) => name === workerName), "disposable target Worker");
  if (!id.test(worker.id ?? "")) throw new Error("Cloudflare did not return the target Worker ID.");

  const healthUrl = `https://${targetHost}/health`;
  const registration = {
    name: "Black Vault staging target", script: workerName, workerId: worker.id,
    binding: "STAGING_CREDENTIAL", accessApp: target.id, policyId: targetPolicy.id,
    health: { url: healthUrl, tokenBinding: "STAGING_HEALTH_ACCESS" },
    apps: applicationTokenId ? [{
      name: "Staging application", tokenId: applicationTokenId,
      health: { url: healthUrl, tokenBinding: "STAGING_APPLICATION_ACCESS" },
    }] : [],
  };
  return {
    name: "black-vault-staging",
    account_id: account,
    main: join(root, "worker", "admin.mjs"),
    compatibility_date: "2026-12-15",
    workers_dev: false,
    preview_urls: false,
    observability: { enabled: false },
    durable_objects: { bindings: [{ name: "VAULT", class_name: "VaultState" }] },
    migrations: [{ tag: "v1", new_sqlite_classes: ["VaultState"] }],
    vars: {
      ADMIN_ORIGIN: `https://${adminHost}`, ADMIN_AUDIENCE: admin.aud, METADATA_AUDIENCE: metadata.aud,
      CF_ACCOUNT_ID: account, OPERATOR_EMAILS: operator, TARGETS: JSON.stringify([registration]),
    },
  };
}

function wrangler(directory, action, secrets) {
  const args = action === "deploy" ? "deploy" : "secret bulk";
  return new Promise((resolve, reject) => {
    const windows = process.platform === "win32";
    const child = windows
      ? spawn("cmd.exe", ["/d", "/c", `npx.cmd --yes wrangler@4.169.1 ${args} --config wrangler.json`],
        { cwd: directory, stdio: [secrets ? "pipe" : "inherit", "inherit", "inherit"] })
      : spawn("npx", ["--yes", "wrangler@4.169.1", ...args.split(" "), "--config", "wrangler.json"],
        { cwd: directory, stdio: [secrets ? "pipe" : "inherit", "inherit", "inherit"] });
    child.once("error", reject);
    child.once("close", (code) => code === 0 ? resolve() : reject(new Error(`Wrangler ${action} failed (exit ${code}).`)));
    if (secrets) {
      child.stdin.on("error", reject);
      child.stdin.end(JSON.stringify(secrets));
    }
  });
}

async function main() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const input = JSON.parse(Buffer.concat(chunks).toString("utf8").replace(/^\ufeff/, ""));
  if (!input.accessToken || !input.workersToken || !input.health?.id || !input.health?.secret ||
      (input.applicationTokenId && (!input.application?.id || !input.application?.secret))) {
    throw new Error("Supply both scoped API tokens and the staging verification credentials.");
  }
  const config = await buildStagingConfiguration(
    cloudflare(input.account, input.accessToken), cloudflare(input.account, input.workersToken), input
  );
  const directory = await mkdtemp(join(tmpdir(), "black-vault-admin-"));
  try {
    await writeFile(join(directory, "wrangler.json"), JSON.stringify(config), { mode: 0o600 });
    await wrangler(directory, "deploy");
    const secrets = {
      CF_ACCESS_TOKEN: input.accessToken, CF_WORKERS_TOKEN: input.workersToken,
      STAGING_HEALTH_ACCESS: JSON.stringify(input.health),
    };
    if (input.applicationTokenId) secrets.STAGING_APPLICATION_ACCESS = JSON.stringify(input.application);
    await wrangler(directory, "secrets", secrets);
    console.log(`Black Vault Worker deployed. Attach ${input.adminHost} to black-vault-staging in Domains if needed.`);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
