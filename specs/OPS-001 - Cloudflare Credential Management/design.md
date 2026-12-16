# Design

Deploy the admin form and executor on a dedicated Cloudflare Worker protected by operator-only Access. The Ubuntu dashboard consumes a read-only projection. A dashboard compromise can misrepresent display data, so the independent admin page loads the selected target and operation details from its own allowlist. The submit handler binds the confirmed operation to that target and current provider state. Admin deploy permissions, authoritative operation state and write identities remain off Ubuntu. Require distinct scopes for Worker management and Access policy management and use resource-specific permissions where available.

Use the existing Worker binding model for the upstream credential and an explicit Service Auth rule for application access. Reconcile provider state before retrying ambiguous results. Check versions and application behavior after deployment. Failed verification is visible with a revision for operator recovery. Rollback for an incompatible Worker revision uses the provider's version controls after the operator confirms the earlier credential is still valid. Cloudflare dashboard operations are the manual alternative. A separate trusted management host is an alternative with its own operating burden.

The local preview uses separate loopback origins and a synthetic provider. It exposes the workflows without accepting real values. It does not depend on live credentials or change Cloudflare. The first preview keeps only process-local metadata. Production accounts, authentication and an independently hosted admin service require staging validation.

[Cloudflare Access for Workers](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) · [Worker roles](https://developers.cloudflare.com/workers/authorization/workers/) · [Cloudflare service tokens](https://developers.cloudflare.com/cloudflare-one/access-controls/service-credentials/service-tokens/)

## Credential version attribution

Stage each Create or Rotate with the documented latest-version merge PATCH. Send only the target `env` secret binding and the operation tag, with `deploy=false`. Record the resulting version ID in the existing operation journal before requesting deployment. Read the ID back and require the matching tag, the reviewed baseline's next version number, and the expected secret binding. Use the recorded ID for promotion. A later uploaded version or changed active deployment blocks promotion. After deployment, require 100% traffic for that version before and after the read-only capability health check.

When the write response is lost, reconcile using provider reads and the same tag and baseline succession requirements. Reconciliation leaves the operation pending when attribution or health is unverified and cannot issue a provider write or promote a staged version. Legacy journal entries can read their baseline version number if necessary. The existing untagged entry stays pending under the [recovery procedure](../../docs/handoff.md#recovery-for-the-original-create). Cloudflare's latest-only operation leaves a race with outside writers, so conduct the later staged acceptance in an exclusive change window and preserve the preflight and promotion checks.

[Patch Latest Worker Version](https://developers.cloudflare.com/api/workers/versions/latest/methods/edit/) · [Create Worker Deployment](https://developers.cloudflare.com/api/workers/deployments/methods/create/)

## Credential health proof

Create and Rotate require a private verifier bound to the registered Worker along with the configured application capability check. The trusted admin Worker derives an operation-specific HMAC key from the submitted credential and the binding and operation IDs. It seals the derived key under an admin-only AES-GCM key before sending the Cloudflare write. The pending journal retains the sealed key across retries and runtime restarts. The journal removes it on successful verification or definitive write rejection. The metadata view excludes it.

The verifier derives the same operation key using the installed value. It signs a fresh challenge and its runtime version ID through the private service binding. A valid response must identify the attributed version. Black Vault observes full traffic for that version before the probes and again afterward. Reconciliation uses new challenges and the existing attribution checks and never resubmits a credential or deploys a version. The original untagged Create remains under the existing support procedure.

The dashboard distinguishes missing bindings, unverified inventory, pending or failed operations, verified inventory and drift. Cached verification on a stale snapshot receives a historical label. Application assignment can verify the Access change while preserving the credential's existing verification state.
