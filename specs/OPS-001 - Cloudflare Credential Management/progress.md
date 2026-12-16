# Progress

The owner selected an independently hosted Cloudflare admin service and designated Ubuntu1 for the dashboard. Black Vault uses project code BLCKVLT. The first specification describes the MagicFinder integration and the separation of privileged operations. TASK-001 is next.

The specification is published in [draft PR #1](https://github.com/bcummings30044/BlackVault/pull/1). The dashboard at `http://127.0.0.1:18091/` and independent admin preview at `http://127.0.0.1:18092/` passed synthetic acceptance. Review v0.1.0 before TASK-003. Cloudflare staging and deployment are pending.

The owner approved v0.1.0 at `e43bb97` on 2026-12-15 with ADAP. TASK-003 is next. Staging requires a trusted off-host environment and a disposable Cloudflare integration.

The owner selected their trusted workstation for live staging. The staging candidate includes the separate admin form, a Cloudflare API adapter, persistent operation records, and the Ubuntu metadata reader. The candidate passed local tests and a Wrangler dry run. The Access assignment uses a dedicated reusable Service Auth policy attached to one registered application. TASK-003B requires the off-host setup and authorized staging resources described in the [staging guide](../../docs/staging.md). Production deployment is pending live acceptance.

The operator deployed the disposable target Worker from Windows and attached its Access-protected custom domain. The unauthenticated health request returned HTTP 403. The operator's authenticated health request returned the expected HTTP 503 before the dummy binding exists. The staging Access helper prepares the admin and metadata applications from the trusted workstation with a scoped Access API token. Live admin deployment and mutation acceptance remain pending.

The operator confirmed the saved staging Access policies for the admin root and the separate `/metadata` path. Each application has one policy and no public path overrides. A subsequent unauthenticated check reached the target with HTTP 403. The admin hostname had no public DNS response at that check because the admin Worker custom domain was still pending. The workstation deployment helper discovers the Access audiences and staging target, then installs the Worker and its runtime bindings.

The first live admin deployment attempt stopped in the preflight on a staging operator policy with two Include rules. The deployment helper can now select an explicit email from that policy and configure only that operator in the Worker. The helper reached no deployment or secret upload step in the failed attempt. A trusted-workstation retry is pending.

The workstation deployed 893fe76 and attached the staging admin domain. Runtime fixes recorded in ebd1a16 restored fresh metadata and same-origin form submission. The operator page and metadata isolation passed live checks. Synthetic creation is pending verification because the serving version has no visible operation tag. Rotation and assignment remain untested. See the [shared handoff](../../docs/handoff.md) for the Ubuntu1 fixture and dashboard checks before returning to Windows.

Ubuntu1 fast-forwarded to Windows handoff `bdb335c`. A fixture reproduced a fully deployed, untagged version with a pending Create. Added operator-visible operation and reviewed version IDs and dashboard coverage for pending status during a failed refresh. The staging Create remains pending. Ubuntu1 ran local checks only. The [handoff](../../docs/handoff.md) returns read-only attribution review to Windows.

On 2026-12-16, Ubuntu1 pulled Windows handoff `2e43b9d` and implemented exact version attribution for future changes using the documented latest-version PATCH. Synthetic checks cover the version response, a lost response, inherited tags, conflicting Worker state and the unresolved legacy Create. The owner limited this pass to local tests and Git. The [shared handoff](../../docs/handoff.md) records the read-only recovery procedure. TASK-003B remains open.

Ubuntu1 confirmed Windows handoff `701f1ef` and integrated the isolated exact-value health design. Synthetic tests verified fresh challenges, version identity, delayed read-only reconciliation and dashboard states. Local workerd accepted the named RPC entrypoint. Return the candidate to Windows for isolated review. Keep the original pending Create and support case #02492402 under the [shared handoff](../../docs/handoff.md).
