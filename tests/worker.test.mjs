import assert from "node:assert/strict";
import test from "node:test";
import admin, { VaultState } from "../worker/admin.mjs";
import { Cloudflare } from "../worker/cloudflare.mjs";

const account = "a".repeat(32);
const initial = "b".repeat(32);
const verified = "c".repeat(32);
const app = {
  name: "Stage app", tokenId: "d".repeat(32),
  health: { url: "https://stage.example.test/health", tokenBinding: "VERIFY" },
};
const target = {
  binding: "STAGING_CREDENTIAL", name: "Stage Worker", script: "stage-worker", workerId: "e".repeat(32),
  accessApp: "f".repeat(32), policyId: "1".repeat(32), health: app.health, apps: [app],
};
const state = {
  exists: true, version: initial, active: [{ version_id: initial, percentage: 100 }], applications: [],
};

test("Cloudflare request scopes, exact version, policy and provider data projection", async () => {
  const requests = [];
  let pendingVersion = initial;
  let activeVersion = initial;
  let tag;
  const unrelated = { service_token: { token_id: "2".repeat(32) } };
  let policy = { id: target.policyId, name: "Dedicated staging policy", app_count: 1,
    decision: "non_identity", include: [unrelated] };
  const api = new Cloudflare({ CF_ACCOUNT_ID: account, CF_WORKERS_TOKEN: "synthetic-workers", CF_ACCESS_TOKEN: "synthetic-access" },
    async (address, options) => {
      const path = new URL(address).pathname;
      requests.push({ path, ...options });
      let result;
      if (path.endsWith("/secrets-bulk")) {
        tag = JSON.parse(options.body).version_tags["workers/tag"];
        pendingVersion = verified;
        result = {};
      } else if (path.endsWith("/secrets")) {
        result = [{ name: target.binding, type: "secret_text", text: "synthetic-should-not-escape" }];
      } else if (path.endsWith("/latest")) {
        result = { id: pendingVersion, annotations: { "workers/tag": tag } };
      } else if (path.endsWith("/deployments")) {
        if (options.method === "POST") {
          activeVersion = JSON.parse(options.body).versions[0].version_id;
        }
        result = { deployments: [{ versions: [{ version_id: activeVersion, percentage: 100 }] }] };
      } else if (path.endsWith(`/policies/${target.policyId}`)) {
        if (options.method === "PUT") policy = { ...policy, ...JSON.parse(options.body) };
        result = policy;
      } else {
        result = { policies: [policy] };
      }
      return Response.json({ success: true, result });
    }
  );
  assert.deepEqual(await api.inspect(target), state);
  await api.changeSecret(target, "synthetic-replacement", "operation-1");
  await assert.rejects(api.verifySecret(target, "operation-1", state), /not serving all traffic/);
  await api.deploySecret(target, "operation-1", state);
  await api.deploySecret(target, "operation-1", state);
  assert.equal(requests.filter(({ method }) => method === "POST").length, 1);
  assert.equal(await api.verifySecret(target, "operation-1", state), verified);
  await assert.rejects(api.verifySecret(target, "unrelated", state), /did not identify/);
  await api.assign(target, app);
  assert.deepEqual((await api.inspect(target)).applications, [app.name]);
  assert.equal(requests.find(({ method }) => method === "PUT").headers.Authorization, "Bearer synthetic-access");
  assert.deepEqual(policy.include, [unrelated, { service_token: { token_id: app.tokenId } }]);
  policy = { ...policy, app_count: 2, include: [unrelated] };
  await assert.rejects(api.assign(target, app), /must be dedicated/);
  assert.equal(requests.find(({ path }) => path.endsWith("/secrets-bulk")).headers.Authorization, "Bearer synthetic-workers");
  assert.equal(requests.every(({ redirect }) => redirect === "manual"), true);
});

function storage() {
  const values = new Map();
  const store = {
    get: async (key) => values.get(key), put: async (key, value) => values.set(key, structuredClone(value)),
    delete: async (key) => values.delete(key), transaction: async (fn) => fn(store),
    list: async ({ prefix, limit, reverse }) => {
      const keys = [...values.keys()].filter((key) => key.startsWith(prefix)).sort();
      if (reverse) keys.reverse();
      return new Map(keys.slice(0, limit).map((key) => [key, values.get(key)]));
    },
  };
  return store;
}

test("admin and metadata audiences are separated and origin is checked", async () => {
  const env = {
    ADMIN_ORIGIN: "https://black-vault.example.test", ADMIN_AUDIENCE: "admin-aud",
    METADATA_AUDIENCE: "metadata-aud", OPERATOR_EMAILS: "operator@example.test",
    VAULT: { idFromName: () => "name", get: () => ({
      fetch: (request) => Response.json({ actor: request.headers.get("Black-Vault-Operator") }),
    }) },
  };
  const ctx = (aud, email = "operator@example.test") => ({ access: { aud, getIdentity: async () => ({ email }) } });
  const send = (path, auth, options) => admin.fetch(new Request(env.ADMIN_ORIGIN + path, options), env, auth);
  assert.equal((await send("/", {}, {})).status, 403);
  assert.equal((await send("/", ctx("metadata-aud"), {})).status, 403);
  assert.equal((await send("/", ctx("admin-aud", "other@example.test"), {})).status, 403);
  assert.equal((await send("/metadata", ctx("admin-aud"), {})).status, 403);
  assert.equal((await send("/apply", ctx("admin-aud"), { method: "POST" })).status, 403);
  const post = (Origin) => send("/review", ctx("admin-aud"), { method: "POST", headers: { Origin } });
  assert.equal((await post("https://other.example.test")).status, 403);
  assert.equal((await post(env.ADMIN_ORIGIN)).status, 200);
  assert.equal((await send("/style.css", ctx("admin-aud"))).headers.get("Referrer-Policy"), "same-origin");
  assert.deepEqual(await (await send("/", ctx("admin-aud"))).json(), { actor: "operator@example.test" });
  assert.deepEqual(await (await send("/metadata", ctx("metadata-aud"), {
    headers: { "Black-Vault-Operator": "spoof@example.test" },
  })).json(), { actor: null });
});

test("an ambiguous write is audited once and reconciliation sends no second write", async () => {
  const store = storage();
  const vault = new VaultState({ storage: store }, { CF_ACCOUNT_ID: account, TARGETS: JSON.stringify([target]) });
  let writes = 0;
  let live = { ...state };
  vault.provider = {
    inspect: async () => live, fullyActive: () => true,
    changeSecret: async () => {
      writes++;
      live = { ...state, version: verified };
      throw new Error("simulated timeout");
    },
    verifySecret: async () => verified,
    verifyHealth: async () => {},
  };
  const submit = (path, form) => vault.fetch(new Request("https://vault.example.test" + path, {
    method: "POST", body: new URLSearchParams(form), headers: { "Black-Vault-Operator": "operator@example.test" },
  }));
  const review = await submit("/review", { binding: target.binding, action: "rotate" });
  assert.equal(review.status, 200);
  const operation = (await review.text()).match(/name="id" value="([^"]+)"/)[1];
  assert.equal((await submit("/apply", { id: operation, value: "synthetic-secret" })).status, 502);
  assert.equal((await submit("/apply", { id: operation, value: "synthetic-secret" })).status, 409);
  assert.equal((await submit("/review", { binding: target.binding, action: "rotate" })).status, 409);
  assert.equal((await submit("/reconcile", { id: operation })).status, 200);
  assert.equal(writes, 1);
  const response = await vault.fetch(new Request("https://vault.example.test/metadata"));
  const body = await response.text();
  assert.match(body, /Verified/);
  assert.doesNotMatch(body, /operator@example.test|synthetic-secret/);
});
test("provider rejects redirects without forwarding credentials", async () => {
  const calls = [];
  const provider = new Cloudflare({
    CF_ACCOUNT_ID: account, CF_WORKERS_TOKEN: "mock",
    VERIFY: JSON.stringify({ id: "mock", secret: "mock" }),
  }, async (_, options) => {
    calls.push(options.redirect);
    return Response.redirect("https://elsewhere.example.test/");
  });
  await assert.rejects(provider.request("/mock"), /unexpected redirect/);
  await assert.rejects(provider.verifyHealth(app.health), /health check failed/);
  assert.deepEqual(calls, ["manual", "manual"]);
});
