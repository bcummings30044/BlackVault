# Test plan

- TEST-001 maps to AC-001. Verify inventory, search, fresh metadata and stale refresh handling.
- TEST-002 maps to AC-002. Verify synthetic creation, rotation, versioning and metadata redaction.
- TEST-003 maps to AC-003. Verify eligible, duplicate and invalid assignments.
- TEST-004 maps to AC-004. Verify origins, stale reviews and failed verification with a synthetic provider. Repeat with a disposable Cloudflare staging integration before release.

## Local preview on 2026-12-15

- `python3 -B -m unittest discover -s tests -v` passed four HTTP integration tests covering stale inventory, synthetic version changes, duplicates, registered targets, origin separation, review integrity and health failures.
- `node --input-type=module --check < public/dashboard.js`, `node --input-type=module --check < public/admin.js`, `python3 -B tools/check_specs.py specs/` and `git diff --cached --check` passed.
- `python3 -B preview.py --dashboard-port 18093 --admin-port 18094` with `node /tmp/magicfinder-dck020-browser/check-blackvault-preview.mjs` served the isolated Chromium fixture. Acceptance passed at 375 and 1280 pixels. It covered keyboard review and confirmation, creation, assignment, search, refresh, stale inventory and a simulated verification failure.
- Live AC-004 is **NOT RUN**. Stage with disposable Cloudflare resources after approval. Verify operator authentication, Worker and Access permissions, provider state and application health, and the separation of secrets from the Ubuntu dashboard.

## ADAP staging candidate on 2026-12-15

- `python3 -B -m unittest discover -s tests -v` passed four preview tests.
- `node tests/worker.test.mjs` passed three tests with mocked Cloudflare responses and an in-memory Durable Object storage double. Checks covered credential version tracking, deployment of the matching tag, a dedicated reusable Access policy, origin and audience separation, metadata projection, and reconciliation without repeating an ambiguous write.
- `wrangler deploy --dry-run --config worker/wrangler.example.toml --outdir <temporary-directory>` with Wrangler 4.169.1 bundled the Worker and found the expected Durable Object binding. `node --check worker/staging-target.mjs`, the dashboard module syntax check and `python3 -B tools/check_specs.py specs/` passed.
- Live AC-004 and production release are **NOT RUN**. The verified build used placeholder configuration. Run the [disposable acceptance checks](../../docs/staging.md#acceptance-on-the-disposable-integration) using the operator's trusted workstation and scoped Cloudflare access.

## Trusted workstation staging handoff

- The disposable target was deployed as Worker version `10dd1350-1bbe-4f9d-a78b-7290588cb07a`. The unauthenticated `GET /health` returned HTTP 403. The operator reported HTTP 503 with the staged verification service token before the test binding was created.
- `node tests/staging-access.test.mjs` passed two fixture tests covering repair and idempotent re-execution, and refusal to overwrite ambiguous or unexpected Access applications. The helper's live configuration run is pending on the trusted workstation.

- `node tests/deploy-staging.test.mjs` passed two fixture tests covering discovery of the registered staging target and audiences, configuration without an assignment test app, and rejection of the dashboard token as an assignment target. The deployment helper still requires a live run on the trusted workstation.

- `node tests/deploy-staging.test.mjs` passed three fixture tests after adding explicit operator selection. The new case covers a policy with multiple eligible addresses, refusal of an unlisted address and a Worker allowlist containing only the chosen operator.

## Ubuntu1 pending Create diagnostics

- `python3 -B -m unittest discover -s tests -v` passed five tests. The dashboard fixture retained a pending Create and its operation ID across a failed metadata refresh.
- `node --test tests/*.test.mjs` passed the three JavaScript test files. The new Worker case verified that a fully deployed version without the matching tag leaves the pending operation unresolved and sends only read requests. Only synthetic provider responses were used.
- The dashboard module syntax check, specification checker and Git whitespace check passed. Live Cloudflare writes and live reconciliation were **NOT RUN**. The existing pending operation remains available for authorized read-only attribution review.

## Ubuntu1 version attribution on 2026-12-16

- `python3 -B -m unittest discover -s tests -v` passed 5 tests.
- `node --test tests/*.test.mjs` passed 11 tests. Worker fixtures verified that the version PATCH stages only the chosen binding with an operation tag, the returned version ID is journaled before deployment, and the deployment request uses that exact ID. The tests also cover stale promotion, binding conflicts, a mismatched or inherited tag, lost-response recovery, a traffic change during health verification, and read-only handling of the original untagged Create.
- `node --check worker/admin.mjs`, `node --check worker/cloudflare.mjs`, `node --input-type=module --check < public/dashboard.js`, `python3 -B tools/check_specs.py specs/` and `git diff --check` passed.
- Live provider acceptance is **NOT RUN**. Keep the original Create pending and follow the [read-only recovery handoff](../../docs/handoff.md#recovery-for-the-original-create). A separate owner decision is required before an isolated live write-path test.

## Ubuntu1 exact credential health verification

- `node --test tests/*.test.mjs` passed 13 tests. The new fixtures check exact Unicode and whitespace, missing credentials, stale runtime versions, old credentials, challenge replay, delayed capability success, retry after a runtime restart and reconciliation with provider reads only. Assignment verification preserves an unverified credential status. The original untagged operation fixture remains pending.
- `python3 -B -m unittest discover -s tests -v` passed 6 tests. The dashboard projects credential states and strips internal proof fields. Refresh failure retains the prior snapshot with the stale flag.
- `node /tmp/blackvault-rpc.2RhmVk/check.cjs` passed a local Miniflare fixture using the named service binding and runtime version metadata at compatibility date 2026-12-04. `node /tmp/blackvault-dashboard.ZM8z1N.mjs` passed Chromium fixtures at 375 and 1280 pixels for fresh and stale state labels, the verification count, pending activity and refresh errors. The dashboard and RPC checks used temporary local harnesses.
- `python3 -B tools/check_specs.py specs/`, `git diff --check`, `node --check` for all Worker modules, and `node --input-type=module --check < public/dashboard.js` passed. Cloudflare acceptance for this revision is **NOT RUN**. The original Create remains pending under support case #02492402.

## Final acceptance review on 2026-12-16

Ubuntu1 fast-forwarded to Windows handoff `60b877e07034d6cfd57b4aa7bdceea7615c14dee`. The isolated Workers used `8f3680c`. The Ubuntu dashboard used `c68b576`. The [shared handoff](../../docs/handoff.md) records the operation and version IDs, observed HTTP statuses, and the historical original Create hold.

| Criterion | Result | Evidence |
|---|---|---|
| AC-001 · Inventory and refresh | Pass | The local HTTP and Chromium fixtures covered inventory with assigned and unassigned bindings, search, refresh after a provider change and retention of the last snapshot on failure. A separate Chromium fixture verified the historical status label. Windows observed one assigned application, zero needing verification and all three operations Verified on the live Ubuntu dashboard after refresh. Drift and simulated outages were covered locally. |
| AC-002 · Create and rotate | Pass | Windows created a missing binding and rotated it on the isolated Worker. Each operation matched its tagged immediate successor, which served 100% of traffic. The private verifier checked the exact installed value and the capability check passed at verification. The initial Create verification failure reconciled under the same operation. Source review confirmed the review form displays the target Worker and binding. Local fixtures covered duplicate Create rejection and kept synthetic credential values and internal proof material out of projected metadata. Journal tests checked for absence of the submitted credential value. |
| AC-003 · Application assignment | Pass | Windows observed HTTP 403 before assignment and HTTP 200 with healthy capability afterward. The dedicated policy retained its original health rule and gained only the intended application rule. Duplicate review kept the policy and journal counts stable. Local fixtures rejected an unregistered application and checked preservation of an unrelated rule. The Windows observation applies to the 24-hour disposable application identity while it was valid. |
| AC-004 · Privilege boundary and verification | Pass | The Ubuntu preview rejected write requests. Local Worker and preview fixtures rejected wrong origins, audiences and invalidated reviews and exposed failed verification. Windows verified operator access, metadata-only GET access and denial at the admin root and write endpoints. Isolated tests exercised separate Worker and Access authorization, failed health checks, read-only reconciliation and full verification. Ubuntu1 consumed projected metadata using its scoped identity, and fixture and source review confirmed that the projection excludes authorization material and submitted values. |

Commands rerun on Ubuntu1 during final review:

- `python3 -B -m unittest discover -s tests -v` passed 6 tests.
- `node --test tests/*.test.mjs` passed 13 tests.
- `python3 -B preview.py --dashboard-port 18196 --admin-port 18197` with the existing Chromium preview harness passed at 375 and 1280 pixels against synthetic data.
- `python3 -B tools/check_specs.py specs/`, `git diff --check`, `node --check` for every Worker module and `node --input-type=module --check < public/dashboard.js` passed.

Production MagicFinder acceptance and staging cleanup were **NOT RUN**. The final review used recorded live evidence and reran local checks. The isolated journal, original pending Create and support case #02492402 were preserved.

## MagicFinder verifier candidate

- TEST-005 maps to AC-005. `node tests/credential-proof.test.mjs` passed four tests for a known Black Vault proof vector, wrong value, exact JSON formatting, rotation, operation and runtime version attribution, challenge changes, malformed inputs and absence of an HTTP proof path.
- `node tests/credential-store-worker.test.mjs` passed eight existing tests covering authorization, input and rate limits, credential validation and quote behavior. `node --test --test-reporter=dot tests/*.test.mjs` passed the MagicFinder JavaScript regression suite. `python3 -B -m unittest discover -s tests -p 'test_mana_pool*.py' -v` passed seven Mana Pool tests.
- A two-version local workerd fixture called the MagicFinder entrypoint via named service bindings from the actual Black Vault verification client. It accepted the original and rotated expected values, rejected the old value and wrong runtime version, and denied an unauthenticated HTTP proof request. The fixture used version metadata and synthetic values at compatibility date 2026-12-01.
- Wrangler 4.169.1 `versions upload --dry-run --config ops/credential-store/wrangler.toml` bundled the candidate and reported the rate limiter and version metadata binding. Both repository specification checks passed. The complete Black Vault regression suite passed six Python and 13 Node tests.
- Ubuntu1 left live acceptance, rollback and production deployment to Windows. Results follow below.

### Windows TASK-004B

Windows verified the transfer digest and Git objects, then reproduced commit `7aed738` from `aee85cc` using `git am`. The default quote handler was unchanged.

- `node tests/credential-proof.test.mjs` passed 4/4 and `node tests/credential-store-worker.test.mjs` passed 8/8.
- `wrangler versions upload --dry-run --config ops/credential-store/wrangler.toml` passed with Wrangler 4.169.1. The build included the limiter and version metadata. No version was uploaded.
- `node interop.mjs` ran a temporary adaptation of the Black Vault Create and Rotate fixture with MagicFinder's proof function, quote handler and synthetic JSON credentials. The simulated provider returned a Sol Ring quote after each change. A forced failure recovered through reconciliation without another version or deployment write. The fixture checked projected metadata for synthetic values and proof fields.
- `node rollback.mjs` ran a temporary Windows simulation. The rotated proof passed. The previous value, changed serialization, wrong version and replay failed. After detaching the simulated verifier and switching to the pinned baseline handler with the same replacement value, the authenticated quote matched. Both handlers returned 403 without the simulated audience, 404 for the authenticated proof path and 200 for the authenticated quote.

These temporary checks used in-process calls, simulated Access context and stubbed provider responses. Windows subsequently ran the live checks below.

### Isolated Cloudflare acceptance on 2026-12-18

**TASK-004B / TEST-005 / AC-005 passed.** Windows ran Black Vault `947ba74` and MagicFinder `7aed738` on separate disposable Workers with a fresh journal, separate Access audiences and a dedicated rate limiter. The operator used the authenticated admin review and apply endpoints through Cloudflare Access on Windows. The initial metadata response showed Binding missing and no activity. The quote returned 502 for the absent credential.

| Step | Operation ID and matching version tag | Serving quote version | Result |
|---|---|---|---|
| Before Create | None | 2 · `608f78dd-9a6e-4e41-8bac-8981e8151038` | No secret binding, 100% traffic |
| Create | `195506b3-fd2f-4456-ba83-49bf609ba4bf` | 3 · `40c112fa-e6fd-482a-9c82-0162dad0a986` | Verified, one deployment, 100%, quote 200 |
| Rotate | `ce0e9e79-a9d2-4bcc-a88e-ea9208a39d13` | 4 · `2c6c4fe3-88bb-4351-aacf-686dd838be46` | Verified, one deployment, 100%, quote 200 |

Both reviews and both first applies returned 200. Each immediate successor had the expected secret binding. Neither operation needed reconciliation. Windows checked the authenticated Sol Ring response for a numeric cost, nonempty groups and no unfilled cards. The metadata identity received 200 on GET /metadata and 403 on GET / and POST /review. The quote identity received 403 on metadata. Anonymous and metadata requests to POST /quote returned 403. An authenticated request to /proof returned 404. Fresh projections contained neither submitted credentials nor proof material.

Windows ran the Black Vault verifier client through Wrangler's remote service binding to the named entrypoint. An initial local-only lookup could not reach the deployed Worker. With the remote binding active, versions 3 and 4 each accepted fresh proofs and rejected a replay and a different expected version. Version 3 rejected changed JSON whitespace. Version 4 rejected the previous value and accepted the replacement. The probe made no credential writes.

**Rollback passed.** Windows detached the admin binding first and confirmed the journal remained attached. The pre-verifier handler from `aee85cc` served a successful quote as version 5, `6c56afa0-9ee0-4972-bd44-4066ddd29414`, retaining the rotated credential. The verifier build on version 6, `33f832d3-daad-4169-b2f1-8d701913cfc8`, confirmed the replacement again. Windows ran `wrangler rollback` to version 5 and confirmed 100% traffic, a successful authenticated quote, unchanged dedicated Service Auth rule, the same denials and no HTTP proof route. Version 6 remained the latest upload. Both events stayed Verified, while inventory correctly showed Drift detected after the serving version changed. No production change was made.

### Production preflight on 2026-12-18

Windows ran the owner-authorized read-only TASK-004C preflight against the existing MagicFinder quote Worker. Black Vault runtime files matched `947ba74` and the clean MagicFinder checkout was `7aed738`.

- The immutable version lookup and latest version both returned version 11, `81e546f8-7eb9-4026-beb0-5b9555d22304`. It served all traffic and is the rollback reference while the credential remains unchanged. No production rollback was attempted.
- Live bindings were `MANA_POOL_CREDENTIAL` (secret text), `ACCESS_AUDIENCE` (plain text) and `QUOTE_LIMIT` (rate limiter, 10 per 60 seconds). The limiter namespace and compatibility date matched the candidate. Version 11 lacks the private verifier.
- The self-hosted Access application targeted this Worker alone. Its audience matched the binding. The dedicated Service Auth policy had one unexpired service identity and no other rules. Windows used that identity for POST /quote with Sol Ring. HTTP 200 returned a filled result with a positive cost equal to subtotal plus shipping. Anonymous POST requests to /quote and /proof returned 403.
- The dashboard showed a workers.dev endpoint with no custom domains or routes. The API confirmed workers.dev enabled and preview URLs disabled. The checked-in MagicFinder configuration sets `workers_dev = false`. Windows preserved `workers_dev = true`, `preview_urls = false` and `keep_vars = true` in a temporary local configuration. Wrangler 4.169.1 passed `wrangler versions upload --dry-run`. The local bundle exported `CredentialVerifier` and referenced runtime version metadata. Retention of live bindings on a future upload still needs verification.
- At the end of this read-only preflight the production admin and metadata applications were absent. The owner subsequently authorized Access setup only.

### Production Access configuration on 2026-12-18

Windows verified the three release modules against MagicFinder `7aed738`. The [release copy](../../docs/magicfinder-release.md#windows-release-configuration) changed only the workers.dev setting. Wrangler 4.169.1 passed the explicit-config dry build. The bundle exported the named verifier and referenced the limiter, audience, credential and runtime metadata. After Access setup, the production quote Worker still served version 11 at 100% with the original Access policy.

Windows created two production Access applications and independently read back both applications and their policies. The root has a single named operator. The exact `/metadata` destination has one Service Auth rule for a new 90-day dashboard identity. Only that policy references the identity. Each policy is attached to one application. The audiences are distinct from each other and from staging. Neither destination had overrides or preflight bypass. The service credential was encrypted on Windows and its local readback matched the issued identity.

This configuration step ended before DNS changes or deployment. The owner subsequently authorized the production release and scoped read-only inventory identities.

### Windows production rollout on 2026-12-18

Windows verified the release folder against MagicFinder `7aed738` and the admin runtime against Black Vault `947ba74`. Wrangler 4.169.1 passed both dry builds. The existing Access identity returned a valid Sol Ring quote on version 11 before upload.

| Production check | Observed result |
|---|---|
| Staged version | `wrangler versions upload` retained the credential binding, audience and limiter. Both version APIs confirmed version 12, `f697de28-f68b-4d49-a048-c723b250dd5a`. The named handler was `CredentialVerifier.prove` and the fourth binding was runtime metadata. The deployment record still showed version 11 at 100%. |
| Promotion | `wrangler versions deploy` promoted exactly version 12 to 100%. Windows confirmed the deployment, workers.dev setting, disabled previews and unchanged Service Auth policy. |
| Quote and proof paths | Authenticated POST /quote returned 200 with Sol Ring filled, a positive cost and matching subtotal plus shipping. Authenticated POST /proof returned 404. Anonymous POST requests to both paths returned 403. |
| Private verifier | Two fresh challenges through a remote named service binding produced distinct, well-formed responses identifying the serving version. This confirmed the runtime and binding. It did not compare the existing production credential with a known value. |
| Black Vault | Admin version `92a153d8-4fba-4a5c-a36c-cb9d45226ca4` served 100% behind the dedicated Access hostname. Windows verified the journal, named binding and distinct audiences. No admin workers.dev or preview endpoint was enabled. |
| Access boundary | Anonymous GET / redirected to Access. Anonymous GET /metadata returned 403. The dashboard identity received 403 on GET /, POST /review and POST /metadata. |
| Operator | After Windows DNS propagation, Chrome reached the production admin origin with the existing operator session. The page showed the expected Worker, binding, application and empty journal. No change was submitted. |
| Projection | The dashboard identity received 200 on GET /metadata. The fresh, field-checked projection showed one assigned application, version 12, an empty journal and no credential or proof material. The existing binding is Unverified because no Black Vault operation has verified its exact value in this journal. |
| Dashboard client | The unmodified Python `Metadata.refresh()` client on Windows retrieved the expected production record at 02:39:23 UTC using the default resolver. This check did not change or verify the Ubuntu1 service. |

Cloudflare denied the secret-binding list to the initial Worker metadata reader and hid policy includes from the application reader. After owner approval, Windows added content read access on the single quote Worker and read access on the single dedicated policy. All four provider reads passed. The production admin holds only those two read-only API identities. No production credential or application assignment was changed.

### Ubuntu1 production dashboard on 2026-12-18

Ubuntu1 reported the separate production user service enabled and active. It runs a copy of the dashboard files from `947ba74` and loads encrypted user-scoped systemd credentials. The isolated dashboard remains separate.

- Ubuntu1 received 403 for anonymous GET /metadata. The metadata identity received 200 for GET /metadata and 403 for GET /, POST /review and POST /metadata. The dashboard returned 404 for POST /api/apply.
- Ubuntu1 loaded fresh inventory at 02:47:20 UTC. POST /api/refresh returned 200 and advanced the timestamp to 02:47:22 UTC. The responses excluded both metadata identity values.
- Windows Chrome refreshed the forwarded dashboard at 02:47:55 UTC. It displayed one binding, one application, the production version 12 ID, Unverified and no recorded changes. The production admin link pointed to the independent admin origin.

### Production rotation on 2026-12-18

The initial write returned 403 and was recorded as Rejected. Windows confirmed version 12 remained latest at 100% before starting a newly confirmed operation. The live baseline quote and local candidate quote against Mana Pool both passed. Cloudflare showed Individual Workers Editor on the single registered quote Worker during the retry.

Black Vault returned 200 for review and apply. The exact-value proof and health probe passed. Windows matched the journal operation to the immediate successor's version tag and confirmed version 13 served 100%. A separate authenticated Sol Ring quote returned 200 with positive cost equal to subtotal plus shipping and no unfilled cards.

Windows restored Metadata Read-only and Content Read-only on the quote Worker. The active admin deployment retained only the two read-only API secrets. Fresh production metadata and the Ubuntu1 browser refresh showed Verified for the binding and latest rotation, one assigned application and zero needing verification.
