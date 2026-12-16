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
