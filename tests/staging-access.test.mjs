import assert from "node:assert/strict";
import test from "node:test";
import { configure } from "../tools/configure-staging-access.mjs";

const hostname = "blackvault-admin-staging.example.test";
const adminId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const metadataId = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const operatorId = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const policyId = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const operator = {
  id: operatorId, name: "Black Vault Staging Operator", decision: "allow",
  include: [{ email: { email: "operator@example.test" } }],
};
const access = {
  id: policyId, name: "Black Vault Staging Metadata Endpoint", decision: "non_identity",
  include: [{ service_token: { token_id: "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee" } }],
};
const admin = {
  id: adminId, aud: "a".repeat(64), name: "blackvault-admin-staging", type: "self_hosted",
  domain: `${hostname}/metadata`, policies: [operator, access], allowed_idps: ["existing-provider"],
};
const existingApp = {
  id: "ffffffff-ffff-ffff-ffff-ffffffffffff", name: "Different application",
  domain: "another.example.test", type: "self_hosted", policies: [],
};

function fixture(config = {}) {
  const apps = new Map([[admin.id, structuredClone(admin)], [existingApp.id, structuredClone(existingApp)]]);
  const writes = [];
  const api = {
    async list(path) {
      return path === "/access/policies" ? [operator, access, ...(config.extraPolicies ?? [])] : [...apps.values()];
    },
    async request(path, method = "GET", body) {
      const id = path.split("/").at(-1);
      if (method === "GET") return structuredClone(apps.get(id));
      writes.push({ path, method, body });
      const app = method === "POST"
        ? { ...body, id: metadataId, aud: "b".repeat(64) } : { ...apps.get(id), ...body };
      apps.set(app.id, app);
      return { id: app.id };
    },
  };
  return { api, apps, writes };
}

test("repairs the admin path and creates metadata once, preserving the existing IdP", async () => {
  const { api, apps, writes } = fixture();
  assert.deepEqual(await configure(api, hostname), { admin: "a".repeat(64), metadata: "b".repeat(64) });
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[0].body.destinations, [{ type: "public", uri: hostname }]);
  assert.deepEqual(writes[0].body.allowed_idps, ["existing-provider"]);
  assert.deepEqual(writes[0].body.policies, [operatorId]);
  assert.deepEqual(writes[1].body.policies, [policyId]);
  assert.equal(writes[1].body.domain, `${hostname}/metadata`);
  assert.equal(writes[1].body.app_launcher_visible, false);
  assert.deepEqual(apps.get(existingApp.id), existingApp);
  await configure(api, hostname);
  assert.equal(writes.length, 2);
});

test("refuses to change applications when an extra policy or ambiguous mapping is present", async () => {
  const { api, apps, writes } = fixture();
  apps.set(admin.id, { ...admin, policies: [...admin.policies, { id: existingApp.id }] });
  await assert.rejects(configure(api, hostname), /unexpected destinations or policies/);
  assert.equal(writes.length, 0);

  const duplicate = fixture({ extraPolicies: [access] });
  await assert.rejects(configure(duplicate.api, hostname), /one metadata endpoint policy/);
  assert.equal(duplicate.writes.length, 0);
});
