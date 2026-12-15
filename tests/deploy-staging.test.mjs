import assert from "node:assert/strict";
import test from "node:test";
import { buildStagingConfiguration } from "../tools/deploy-staging.mjs";

const ids = "abcdef12345678".split("").map((char) => char.repeat(32));
const [account, admin, metadata, target, operatorPolicy, metadataPolicy, targetPolicy, workerId, healthToken, metadataToken, testToken] = ids;
const adminHost = "blackvault-admin-staging.example.test";
const targetHost = "blackvault-target-staging.example.test";
const apps = [
  { type: "self_hosted", domain: adminHost, id: admin, aud: "a".repeat(64),
    policies: [{ id: operatorPolicy, decision: "allow" }] },
  { type: "self_hosted", domain: `${adminHost}/metadata`, id: metadata, aud: "b".repeat(64),
    policies: [{ id: metadataPolicy, decision: "non_identity" }] },
  { type: "self_hosted", domain: targetHost, id: target, aud: "c".repeat(64),
    policies: [{ id: targetPolicy, decision: "non_identity" }] },
];
const records = new Map([
  ...apps.map((item) => [`/access/apps/${item.id}`, item]),
  [`/access/policies/${operatorPolicy}`, { include: [{ email: { email: "operator@example.test" } }] }],
  [`/access/policies/${metadataPolicy}`, { include: [{ service_token: { token_id: metadataToken } }] }],
  [`/access/policies/${targetPolicy}`, { app_count: 1, include: [{ service_token: { token_id: healthToken } }] }],
]);
const access = { list: async () => apps, request: async (path) => records.get(path) };
const workers = { list: async () => [{ name: "black-vault-staging-target", id: workerId }] };

test("discovers the staging audiences, target Worker and policy with read-only requests", async () => {
  const config = await buildStagingConfiguration(access, workers, {
    account, adminHost, targetHost, applicationTokenId: testToken,
  });
  assert.equal(config.vars.ADMIN_AUDIENCE, apps[0].aud);
  assert.equal(config.vars.METADATA_AUDIENCE, apps[1].aud);
  assert.equal(config.workers_dev, false);
  assert.deepEqual(JSON.parse(config.vars.TARGETS)[0], {
    name: "Black Vault staging target", script: "black-vault-staging-target",
    workerId, binding: "STAGING_CREDENTIAL", accessApp: target, policyId: targetPolicy,
    health: { url: `https://${targetHost}/health`, tokenBinding: "STAGING_HEALTH_ACCESS" },
    apps: [{ name: "Staging application", tokenId: testToken,
      health: { url: `https://${targetHost}/health`, tokenBinding: "STAGING_APPLICATION_ACCESS" } }],
  });
  assert.doesNotMatch(JSON.stringify(config), /CF_ACCESS_TOKEN|CF_WORKERS_TOKEN/);
});

test("accepts staging before assignment setup and rejects reusing the dashboard token", async () => {
  const config = await buildStagingConfiguration(access, workers, { account, adminHost, targetHost });
  assert.deepEqual(JSON.parse(config.vars.TARGETS)[0].apps, []);
  await assert.rejects(
    buildStagingConfiguration(access, workers, { account, adminHost, targetHost, applicationTokenId: metadataToken }),
    /dedicated target policies/
  );
});

test("a multi-email Access policy requires an explicit matching operator and authorizes only that address", async () => {
  const withMultipleEmails = {
    ...access,
    request: async (path) => path.endsWith(operatorPolicy) ? {
      include: [
        { email: { email: "operator@example.test" } },
        { email: { email: "another@example.test" } },
      ],
    } : access.request(path),
  };
  const settings = { account, adminHost, targetHost };
  await assert.rejects(buildStagingConfiguration(withMultipleEmails, workers, settings), /Supply operatorEmail/);
  await assert.rejects(buildStagingConfiguration(withMultipleEmails, workers, {
    ...settings, operatorEmail: "unknown@example.test",
  }), /must match an explicit Email Include rule/);
  const config = await buildStagingConfiguration(withMultipleEmails, workers, {
    ...settings, operatorEmail: " Operator@Example.Test ",
  });
  assert.equal(config.vars.OPERATOR_EMAILS, "operator@example.test");
});
