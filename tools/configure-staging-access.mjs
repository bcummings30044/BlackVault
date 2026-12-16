import { pathToFileURL } from "node:url";

const ADMIN = "blackvault-admin-staging";
const METADATA = "blackvault-metadata-staging";
const OPERATOR_POLICY = "Black Vault Staging Operator";
const METADATA_POLICY = "Black Vault Staging Metadata Endpoint";
const accountId = /^[a-f0-9]{32}$/i;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const audience = /^[a-f0-9]{64}$/i;
const settings = [
  "allowed_idps", "allow_authenticate_via_warp", "app_launcher_visible", "auto_redirect_to_identity",
  "cors_headers", "custom_deny_message", "custom_deny_url", "custom_non_identity_deny_url",
  "enable_binding_cookie", "http_only_cookie_attribute", "logo_url", "options_preflight_bypass",
  "path_cookie_attribute", "read_service_tokens_from_header", "same_site_cookie_attribute",
  "service_auth_401_redirect", "session_duration", "skip_app_launcher_login_page", "tags",
];
const uri = (value) => (value ?? "").replace(/^https:\/\//i, "").replace(/\/$/, "");
const destinations = (app) => [...new Set([app.domain, ...(app.destinations ?? []).map((entry) => entry.uri)]
  .filter(Boolean).map(uri))];
const policyIds = (app) => (app.policies ?? []).map((policy) => typeof policy === "string" ? policy : policy.id);

function only(items, name, { optional = false } = {}) {
  if (items.length > 1 || (!items.length && !optional)) {
    throw new Error(`Expected one ${name}, found ${items.length}. No ambiguous object will be updated.`);
  }
  return items[0];
}

function matchesPolicy(policy, decision, field, property) {
  return policy.decision === decision && policy.include?.length === 1 &&
    Object.keys(policy.include[0]).length === 1 &&
    Boolean(policy.include[0][field]?.[property]) &&
    !policy.require?.length && !policy.exclude?.length;
}

function payload(existing, name, hostname, policy) {
  const selected = Object.fromEntries(settings.filter((key) => existing?.[key] != null)
    .map((key) => [key, existing[key]]));
  return {
    ...selected, name, type: "self_hosted", domain: hostname,
    destinations: [{ type: "public", uri: hostname }], policies: [policy],
    use_clientless_isolation_app_launcher_url: false,
    ...(name === METADATA ? { app_launcher_visible: false } : {}),
  };
}

function checkExisting(app, allowedDestinations, allowedPolicies) {
  if (!app) return;
  if (app.type !== "self_hosted" || !uuid.test(app.id) ||
      destinations(app).length !== 1 || !allowedDestinations.includes(destinations(app)[0]) ||
      (app.destinations ?? []).some((entry) => entry.type !== "public" || entry.overrides?.length) ||
      policyIds(app).some((id) => !allowedPolicies.includes(id))) {
    throw new Error(`The existing ${app.name} has unexpected destinations or policies. Review it before applying changes.`);
  }
}

function isConfigured(app, destination, policy) {
  const ids = policyIds(app);
  return destinations(app).length === 1 && destinations(app)[0] === destination &&
    ids.length === 1 && ids[0] === policy && !app.use_clientless_isolation_app_launcher_url;
}

export async function configure(api, hostname) {
  if (!/^blackvault-admin-staging\.[a-z0-9.-]+$/i.test(hostname)) {
    throw new Error("Supply the Black Vault staging admin hostname.");
  }
  const metadataPath = `${hostname}/metadata`;
  const [policies, apps] = await Promise.all([api.list("/access/policies"), api.list("/access/apps")]);
  const operator = only(policies.filter(({ name }) => name === OPERATOR_POLICY), "staging operator policy");
  const metadata = only(policies.filter(({ name }) => name === METADATA_POLICY), "metadata endpoint policy");
  if (!uuid.test(operator.id) || !uuid.test(metadata.id) ||
      !matchesPolicy(operator, "allow", "email", "email") ||
      !matchesPolicy(metadata, "non_identity", "service_token", "token_id")) {
    throw new Error("Verify that the operator policy has one Email Allow rule and the metadata policy has one Service Token rule.");
  }

  const listedAdmin = only(apps.filter(({ name }) => name === ADMIN), "staging admin application");
  const listedMetadata = only(apps.filter((app) => app.id !== listedAdmin.id &&
    (app.name === METADATA || destinations(app).includes(metadataPath))),
  "staging metadata application", { optional: true });
  const unrecognizedRoot = apps.some((app) => app.id !== listedAdmin.id && destinations(app).includes(hostname));
  if (unrecognizedRoot) throw new Error("Another application already covers the exact admin hostname.");

  const existing = async (app) => {
    if (!app) return undefined;
    if (!uuid.test(app.id ?? "")) throw new Error("Cloudflare did not return an application ID.");
    return api.request(`/access/apps/${app.id}`);
  };
  const [admin, metadataApp] = await Promise.all([existing(listedAdmin), existing(listedMetadata)]);
  if (admin.name !== ADMIN) throw new Error("The staging admin application name changed.");
  checkExisting(admin, [hostname, metadataPath], [operator.id, metadata.id]);
  checkExisting(metadataApp, [metadataPath], [metadata.id]);

  const updatedAdmin = isConfigured(admin, hostname, operator.id) ? admin :
    await existing(await api.request(`/access/apps/${admin.id}`, "PUT", payload(admin, ADMIN, hostname, operator.id)));
  if (!isConfigured(updatedAdmin, hostname, operator.id)) {
    throw new Error("Cloudflare did not confirm the expected admin destination and policy.");
  }

  const updatedMetadata = metadataApp && isConfigured(metadataApp, metadataPath, metadata.id) ? metadataApp :
    await existing(await api.request(metadataApp ? `/access/apps/${metadataApp.id}` : "/access/apps",
      metadataApp ? "PUT" : "POST", payload(metadataApp, METADATA, metadataPath, metadata.id)));
  if (!isConfigured(updatedMetadata, metadataPath, metadata.id)) {
    throw new Error("Cloudflare did not confirm the expected metadata destination and policy.");
  }
  if (!audience.test(updatedAdmin.aud) || !audience.test(updatedMetadata.aud) ||
      updatedAdmin.aud === updatedMetadata.aud) {
    throw new Error("Cloudflare did not return two distinct application audiences.");
  }
  return { admin: updatedAdmin.aud, metadata: updatedMetadata.aud };
}

export function cloudflare(id, token) {
  async function envelope(path, method = "GET", body) {
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${id}${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      redirect: "error", signal: AbortSignal.timeout(20000),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok || data.success !== true) {
      const messages = (data.errors ?? []).map(({ message }) => message).filter(Boolean).join(" ");
      throw new Error(`Cloudflare returned HTTP ${response.status}. ${messages.replaceAll(token, "[redacted]")}`);
    }
    return data;
  }
  return {
    request: async (...args) => (await envelope(...args)).result,
    list: async (path) => {
      const results = [];
      for (let page = 1; page <= 100; page++) {
        const data = await envelope(`${path}?page=${page}&per_page=100`);
        if (!Array.isArray(data.result)) throw new Error("Cloudflare did not return a list.");
        results.push(...data.result);
        if (data.result_info?.total_pages !== undefined
          ? page >= data.result_info.total_pages : data.result.length < 100) return results;
      }
      throw new Error("Cloudflare returned too many result pages.");
    },
  };
}

async function main() {
  const [id, hostname] = process.argv.slice(2);
  if (!accountId.test(id ?? "")) throw new Error("Supply your 32-character Cloudflare Account ID.");
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const token = Buffer.concat(chunks).toString("utf8").trim();
  if (!token || /\s/.test(token)) throw new Error("Supply the Cloudflare API token through standard input.");
  const result = await configure(cloudflare(id, token), hostname ?? "");
  console.log(`Admin Access verified at https://${hostname}/
Metadata Access verified at https://${hostname}/metadata
ADMIN_AUDIENCE=${result.admin}
METADATA_AUDIENCE=${result.metadata}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
