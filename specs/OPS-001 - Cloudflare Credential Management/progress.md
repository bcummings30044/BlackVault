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

## Final acceptance on 2026-12-16

Windows completed isolated Assign acceptance and saw Verified for Create, Rotate and Assign after refreshing the live Ubuntu dashboard. Ubuntu1 reviewed handoff `60b877e` against v0.1.0. AC-001 through AC-004 passed using the recorded disposable Cloudflare evidence and the regression fixtures. TASK-003B is complete. See the [acceptance matrix](test-plan.md#final-acceptance-review-on-2026-12-16).

PR #1 is ready to leave draft for final owner review and a code merge. GitHub reported the draft mergeable into `main` and showed no reported checks. The regression results were run locally. TASK-004 remains open for the MagicFinder production release.

## Release and cleanup

- Before production rollout, authorize and confirm the MagicFinder target and binding, dedicated Service Auth policy, production admin and metadata audiences, independent scoped identities, private exact-value verifier and approved capability probe. The staging verifier checks the disposable target binding. Confirm the MagicFinder integration can prove its own installed credential and verify the production dashboard through its metadata-only identity.
- From the trusted workstation, review the production change and rollback plan, schedule the authorized release and smoke-test MagicFinder and dashboard behavior. Exclude the original held integration from changes while its untagged Create remains unresolved under Cloudflare support case #02492402. Continue the existing read-only recovery procedure if Cloudflare supplies authoritative attribution.
- Preserve the isolated acceptance evidence. After separate cleanup authorization, review dependencies and retire the disposable Workers and journal, custom domains or routes, Access applications and dedicated policies, test identities and any temporary deployment API tokens. Confirm expired credentials are retired. A policy entry can remain after token expiry. On Ubuntu1, retire the isolated dashboard service and its encrypted test metadata credentials once the isolated endpoint is no longer needed. Keep shared and original staging resources out of the cleanup scope.

The owner confirmed ADAP for reviewed revision `4c91664` on 2026-12-16. PR #1 tracks Git publication. TASK-004 remains open for the trusted workstation. The tracked verifier and deployment helper cover disposable staging. The trusted workstation must confirm the production MagicFinder target and its private verifier before any production operation.

## MagicFinder verifier candidate

Windows confirmed production version 11 and the existing Sol Ring quote contract. The verifier candidate is MagicFinder commit `7aed738d2ee44ac461a99b8940bc16dcd8b70aa4`. Ubuntu1 tested the named entrypoint with Black Vault's actual verification client in local workerd, with correct, incorrect and rotated synthetic credentials and mismatched runtime versions. See the [deployment and rollback plan](../../docs/magicfinder-release.md). Preserve the original pending Create and support case #02492402.

On 2026-12-18 the owner gave ADAP for v0.2.0 at Black Vault revision `947ba74` with MagicFinder verifier revision `7aed738`. Ubuntu1 reran the Black Vault and MagicFinder fixture tests. The trusted Windows workstation owns TASK-004B isolated acceptance and the rollback rehearsal. TASK-004C requires passing TASK-004B and separate production authorization.

Windows completed [TASK-004B and AC-005](test-plan.md#isolated-cloudflare-acceptance-on-2026-12-18) on 2026-12-18 UTC. Both live operations verified and the isolated rollback passed. The disposable admin verifier remains detached. Retain the journal and test resources pending cleanup authorization.

The owner separately authorized TASK-004C production deployment on 2026-12-18 UTC. Windows [deployed the verifier and read-only admin service](test-plan.md#windows-production-rollout-on-2026-12-18). The existing MagicFinder credential and Service Auth assignment were preserved. Production inventory reads are enabled. Credential changes remain disabled and require separate authorization.
