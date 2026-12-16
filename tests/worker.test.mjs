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
  exists: true, version: initial, versionNumber: 7, active: [{ version_id: initial, percentage: 100 }], applications: [],
};

test("Cloudflare request scopes, exact version, policy and provider data projection", async () => {
  const requests = [];
  const versions = new Map([[initial, { id: initial, number: 7 }]]);
  const unrelatedVersion = "3".repeat(32);
  let latestVersion = initial;
  let activeVersion = initial;
  const unrelated = { service_token: { token_id: "2".repeat(32) } };
  let policy = { id: target.policyId, name: "Dedicated staging policy", app_count: 1,
    decision: "non_identity", include: [unrelated] };
  const api = new Cloudflare({ CF_ACCOUNT_ID: account, CF_WORKERS_TOKEN: "synthetic-workers", CF_ACCESS_TOKEN: "synthetic-access" },
    async (address, options) => {
      const path = new URL(address).pathname;
      requests.push({ path, ...options });
      let result;
      if (path.endsWith("/versions/latest") && options.method === "PATCH") {
        assert.equal(new URL(address).search, "?deploy=false");
        const body = JSON.parse(options.body);
        assert.deepEqual(body, {
          env: { [target.binding]: { text: "synthetic-replacement", type: "secret_text" } },
          annotations: { "workers/tag": "operation-1" },
        });
        latestVersion = verified;
        versions.set(verified, {
          id: verified, number: 8, annotations: body.annotations,
          env: { [target.binding]: { type: "secret_text" } },
        });
        result = { id: verified };
      } else if (path.endsWith("/secrets")) {
        result = [{ name: target.binding, type: "secret_text", text: "synthetic-should-not-escape" }];
      } else if (path.includes("/versions/")) {
        const revision = path.split("/").at(-1);
        result = versions.get(revision === "latest" ? latestVersion : revision);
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
  const returnedVersion = await api.changeSecret(target, "synthetic-replacement", "operation-1");
  assert.equal(returnedVersion, verified);
  await assert.rejects(api.verifySecret(target, "operation-1", state, returnedVersion), /not serving all traffic/);

  versions.set(unrelatedVersion, { id: unrelatedVersion, number: 9, annotations: versions.get(verified).annotations });
  latestVersion = unrelatedVersion;
  await assert.rejects(api.deploySecret(target, "operation-1", state, returnedVersion), /newer Worker version/);
  await assert.rejects(api.verifySecret(target, "operation-1", state), /immediate successor/);
  assert.equal(requests.some(({ method }) => method === "POST"), false);

  latestVersion = verified;
  await api.deploySecret(target, "operation-1", state, returnedVersion);
  await api.deploySecret(target, "operation-1", state, returnedVersion);
  const deployments = requests.filter(({ method }) => method === "POST");
  assert.equal(deployments.length, 1);
  assert.deepEqual(JSON.parse(deployments[0].body).versions, [{ version_id: returnedVersion, percentage: 100 }]);
  assert.equal(await api.verifySecret(target, "operation-1", state, returnedVersion), verified);
  assert.equal(await api.verifySecret(target, "operation-1", state), verified);
  await assert.rejects(api.verifySecret(target, "unrelated", state, returnedVersion), /did not identify/);
  const exactVersion = versions.get(verified);
  versions.set(verified, { ...exactVersion, env: {} });
  await assert.rejects(api.verifySecret(target, "operation-1", state, returnedVersion), /expected secret binding/);
  versions.set(verified, exactVersion);
  await api.assign(target, app);
  assert.deepEqual((await api.inspect(target)).applications, [app.name]);
  assert.equal(requests.find(({ method }) => method === "PUT").headers.Authorization, "Bearer synthetic-access");
  assert.deepEqual(policy.include, [unrelated, { service_token: { token_id: app.tokenId } }]);
  policy = { ...policy, app_count: 2, include: [unrelated] };
  await assert.rejects(api.assign(target, app), /must be dedicated/);
  assert.equal(requests.find(({ method }) => method === "PATCH").headers.Authorization, "Bearer synthetic-workers");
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
    verifySecret: async (_target, _operation, _before, writeVersion) => {
      assert.equal(writeVersion, undefined);
      return verified;
    },
    active: async () => [{ version_id: verified, percentage: 100 }],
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

test("a pending Create remains visible and a fully deployed untagged version cannot reconcile it", async () => {
  const store = storage();
  const vault = new VaultState({ storage: store }, { CF_ACCOUNT_ID: account, TARGETS: JSON.stringify([target]) });
  const operation = "773a8dda-ec47-452a-a5eb-89f2a2f0ffcb";
  const at = "2026-12-15T22:00:00Z";
  const before = { exists: false, version: initial, active: state.active, applications: [] };
  const stored = {
    id: operation, action: "create", binding: target.binding, actor: "operator@example.test",
    at, before, registration: JSON.stringify(target), status: "Applied · verification pending", unresolved: true,
  };
  await vault.saveEvent(stored);

  const calls = [];
  let bindingVisible = false;
  vault.provider = new Cloudflare({ CF_ACCOUNT_ID: account, CF_WORKERS_TOKEN: "mock", CF_ACCESS_TOKEN: "mock" },
    async (address, options) => {
      const path = new URL(address).pathname;
      calls.push({ path, method: options.method });
      const result = path.endsWith("/secrets")
        ? (bindingVisible ? [{ name: target.binding, type: "secret_text" }] : [])
        : path.endsWith("/latest") ? { id: verified, annotations: {} }
          : path.endsWith("/deployments") ? { deployments: [{ versions: [{ version_id: verified, percentage: 100 }] }] }
            : { policies: [] };
      return Response.json({ success: true, result });
    });

  const snapshot = await (await vault.fetch(new Request("https://vault.example.test/metadata"))).json();
  assert.equal(snapshot.credentials[0].status, stored.status);
  assert.equal(snapshot.activity[0].id, operation);
  assert.doesNotMatch(JSON.stringify(snapshot), /operator@example.test/);

  const root = await vault.fetch(new Request("https://vault.example.test/", {
    headers: { "Black-Vault-Operator": "operator@example.test" },
  }));
  assert.match(await root.text(), new RegExp(`Operation ID <code>${operation}</code>`));

  bindingVisible = true;
  const reconciliation = await vault.fetch(new Request("https://vault.example.test/reconcile", {
    method: "POST", body: new URLSearchParams({ id: operation }),
    headers: { "Black-Vault-Operator": "operator@example.test" },
  }));
  assert.equal(reconciliation.status, 502);
  assert.match(await reconciliation.text(), /has no matching operation tag/);
  assert.equal(await store.get(`pending:${target.binding}`), `event:${at}:${operation}`);
  assert.equal(await store.get(`verified:${target.binding}`), undefined);
  assert.equal(calls.some(({ method }) => method !== "GET"), false);
  assert.equal(calls.some(({ path }) => path === "/health"), false);
});

test("the write response ID survives a failed deployment and reconciliation never deploys", async () => {
  const store = storage();
  const vault = new VaultState({ storage: store }, { CF_ACCOUNT_ID: account, TARGETS: JSON.stringify([target]) });
  let current = { ...state, exists: false };
  let deployedVersion = initial;
  let healthChangesTraffic = false;
  let writes = 0;
  let deployments = 0;
  vault.provider = {
    inspect: async () => current,
    fullyActive: (versions, expected) => versions.length === 1 && versions[0].version_id === expected,
    changeSecret: async () => {
      writes++;
      current = { ...state, version: verified, versionNumber: 8 };
      return verified;
    },
    deploySecret: async (_target, operation, _before, writeVersion) => {
      deployments++;
      const key = await store.get(`pending:${target.binding}`);
      const record = await store.get(key);
      assert.equal(record.id, operation);
      assert.equal(record.writeVersion, writeVersion);
      assert.equal(writeVersion, verified);
      throw new Error("synthetic deployment timeout");
    },
    verifySecret: async (_target, _operation, _before, writeVersion) => {
      assert.equal(writeVersion, verified);
      if (writeVersion !== deployedVersion) throw new Error("not deployed");
      return writeVersion;
    },
    verifyHealth: async () => {
      if (healthChangesTraffic) deployedVersion = initial;
    },
    active: async () => [{ version_id: deployedVersion, percentage: 100 }],
  };
  const submit = (path, form) => vault.fetch(new Request("https://vault.example.test" + path, {
    method: "POST", body: new URLSearchParams(form), headers: { "Black-Vault-Operator": "operator@example.test" },
  }));
  current = { ...current, bindingConflict: true };
  assert.equal((await submit("/review", { action: "create", binding: target.binding })).status, 409);
  assert.equal(writes, 0);
  current = { ...state, exists: false };
  const review = await submit("/review", { action: "create", binding: target.binding });
  assert.equal(review.status, 200);
  const operation = (await review.text()).match(/name="id" value="([^"]+)"/)[1];
  assert.equal((await submit("/apply", { id: operation, value: "synthetic-value" })).status, 502);
  const pending = await store.get(`pending:${target.binding}`);
  assert.equal((await store.get(pending)).writeVersion, verified);
  assert.doesNotMatch(JSON.stringify(await store.get(pending)), /synthetic-value/);
  assert.equal((await submit("/reconcile", { id: operation })).status, 502);
  assert.equal(await store.get(`pending:${target.binding}`), pending);
  deployedVersion = verified;
  healthChangesTraffic = true;
  assert.equal((await submit("/reconcile", { id: operation })).status, 502);
  assert.equal(await store.get(`pending:${target.binding}`), pending);
  assert.equal(await store.get(`verified:${target.binding}`), undefined);
  deployedVersion = verified;
  healthChangesTraffic = false;
  assert.equal((await submit("/reconcile", { id: operation })).status, 200);
  assert.equal(await store.get(`pending:${target.binding}`), undefined);
  assert.equal(writes, 1);
  assert.equal(deployments, 1);
});
