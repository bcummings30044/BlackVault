# Black Vault handoff

Black Vault uses [one GitHub repository](https://github.com/bcummings30044/BlackVault) and two separate working environments. This file is the current handoff. Update the status, evidence, next action and owner at each transfer.

| Environment | Open this project | Responsibility |
|---|---|---|
| Windows trusted workstation | In ChatGPT Desktop, open a local clone of BlackVault and choose **This computer**. | Use the local Cloudflare browser session and PowerShell to authorize and deploy the admin Worker, enter credential values, and run operator and mutation checks. |
| Ubuntu1 | In VS Code Remote SSH, open `/home/madness/work/blackvault`. | Maintain source, fixtures and the Ubuntu dashboard. Run local and public endpoint checks. Use the dashboard's scoped read-only identity for authenticated metadata checks. |

## Current handoff

| Field | Status |
|---|---|
| Feature | OPS-001 v0.1.0, Cloudflare Credential Management |
| Review | Owner approved with ADAP. [PR #1](https://github.com/bcummings30044/BlackVault/pull/1) tracks staging and release. |
| Branch | `feature/credential-management`. Ubuntu1 fast-forwarded to and confirmed Windows handoff `a320087cd67a1ff8016f784a32799aa73b546a05` before these changes. Use the current PR head. |
| Earlier Access checks | Windows verified operator sign-in, metadata access with the dashboard identity and denial of that identity at the admin root. Ubuntu1 previously verified the unauthenticated responses. |
| Windows attribution findings | The original Create remains pending under Cloudflare support case #02492402 and the binding exists. The observed version serves 100% of traffic. Cloudflare's audit record confirms a secret update on the target but supplies neither the operation ID nor resulting version ID. Read-only reconciliation could not establish attribution. |
| Ubuntu1 implementation | Create and Rotate require the tagged immediate successor, its secret binding and full traffic before and after health verification. A private service binding proves the exact value for the attributed runtime version with a fresh HMAC challenge. The admin Worker keeps a sealed operation-specific verification key while pending. Reconciliation can retry proof after propagation using provider reads and health probes. The dashboard distinguishes missing, pending, failed, verified, stale and drift states. |
| Ubuntu1 verification | `python3 -B -m unittest discover -s tests -v` passed 6 tests and `node --test tests/*.test.mjs` passed 13 tests. Syntax, whitespace and specification checks passed. Local workerd verified the named RPC entrypoint and runtime version metadata at compatibility date 2026-12-04, the newest date supported by the installed binary. Chromium fixtures passed dashboard states and refresh failure at 375 and 1280 pixels. All checks used synthetic data. |
| Windows read-only review of `2e83cf8` | Wrangler confirmed reviewed version 1 lacked the secret binding and version 2 added it and serves 100% of traffic. Neither version nor the deployment records contained the original operation ID. No matching tag or request correlation field was visible. The earlier audit finding still applies. A fresh browser audit check was unavailable. The candidate requires a matching tag even for an immediate successor, so it cannot resolve this legacy Create. No deployment or credential change was made. |
| Isolated Windows acceptance, 2026-12-16 | Owner approved a separate test. Ran the 2e83cf8 VaultState review/apply and Cloudflare provider locally with a separate journal, new private Worker, distinct binding and no Access assignments. Both live version PATCH requests staged tagged versions. Each returned ID matched the immediate successor and served 100% after promotion. Create and Rotate both reached Verified. The initial rotation verification failed and read-only reconciliation passed five seconds later. No write was replayed. |
| Exact health check | A private service binding checked a fresh HMAC-SHA256 challenge against the installed synthetic credential. Empty baseline returned 503. After Create the first proof returned 200 and the future proof 403. After Rotate the replacement returned 200 and the original returned 403. Both journal IDs matched their Cloudflare version tags. No isolated entries remain pending. This test did not exercise the deployed admin UI, shared Durable Object or Ubuntu dashboard. |
| Windows isolated acceptance | On 2026-12-16 UTC, Windows deployed `8f3680c` with separate Workers and a fresh journal. Operator access succeeded. The metadata identity received 200 on GET /metadata and 403 on GET /, POST /review and POST /metadata using Node transport. Windows Python urllib received Cloudflare error 1010. Fresh metadata initially showed Binding missing and no activity. |
| Isolated Create | Operation `73a55a6c-07ac-4e16-9ad3-79860eb3fd47` matched version `58e45840-4bb5-40a2-9821-6fd15640ca6f`. Metadata showed verification failed at 06:12:00 UTC and Verified at 06:12:14 after Check provider state. No replay or second deployment occurred. |
| Isolated Rotate | Operation `1c36f104-9580-4276-bfc7-e030c18dfe8d` matched version `a58013bd-ba15-4570-a2a5-50e8dda580f4`. Both exact-value and capability checks passed. Each operation produced one tagged deployment at 100% traffic. Fresh metadata showed both Verified at 06:12:52 UTC. |
| Dashboard defect | Both live events omitted `application`. On Windows, dashboard.py retained the stale pre-Create inventory. A fixture reproduced the failure with an absent key and passed with explicit null. Direct metadata remained fresh. |
| Ubuntu1 dashboard fix | The metadata parser now projects missing activity `application` and `version` as null. The other existing required activity fields remain required. A malformed response or failed refresh preserves the prior snapshot and marks it stale. |
| Ubuntu1 dashboard regression | All 6 Python and 13 JavaScript tests passed, along with the specification and whitespace checks. Chromium against the real dashboard handler with synthetic upstream metadata showed both activity rows, accepted the omitted fields and labeled a verified row historical after a simulated refresh failure. |
| Ubuntu1 isolated read-only check | Unauthenticated GET /metadata on the isolated admin returned HTTP 403. Python urllib reported Cloudflare error 1010. Authenticated dashboard verification is pending because this Ubuntu1 session could not locate the existing scoped metadata identity. The listener at port 18091 is a synthetic preview. |
| Next owner | **Windows · ChatGPT Desktop · This computer** |
| Next action | Review the dashboard fix. Identify the existing isolated metadata credential directory or systemd service on Ubuntu1, or make that existing metadata-only identity available through the approved credential store. Share the location with Ubuntu1 so it can run the authenticated GET-only dashboard check. Report whether the normal Python transport reaches fresh metadata. |
| Pending | The original untagged Create and support case #02492402 remain untouched. Authenticated Ubuntu dashboard acceptance, application assignment and production release remain pending. |

## Findings and attribution for future writes

The bulk secret API returns secret binding metadata. Its optional version tags did not produce a usable tag in the observed staging operation. Cloudflare also documents a version merge PATCH that accepts a single `env` binding and a `workers/tag` annotation in the same request. It returns the new version ID and supports staging without deployment using `deploy=false`. Wrangler's versioned secret workflow similarly stages a version before deployment. [Bulk secret API](https://developers.cloudflare.com/api/workers/secrets/methods/bulk-edit/) · [Patch Latest Worker Version](https://developers.cloudflare.com/api/workers/versions/latest/methods/edit/) · [Wrangler secret workflow](https://developers.cloudflare.com/workers/configuration/secrets/#adding-secrets-to-your-project)

Black Vault records the exact ID from the PATCH response and reads that version back. It requires the operation tag and next version number after the reviewed baseline, since a later merge patch can inherit annotations. If the response is lost, reconciliation can use the latest version only when it meets those same attribution checks. It never sends a secret or deployment write. Cloudflare documents patching the latest version only, so conduct any later authorized live write-path test with a disposable target and an exclusive change window. A newer version or changed deployment blocks promotion. [Get Worker Version](https://developers.cloudflare.com/api/workers/versions/methods/get/) · [Worker deployments](https://developers.cloudflare.com/workers/versions-and-deployments/)

## Recovery for the original Create

1. On the trusted workstation, preserve the pending journal entry and Cloudflare support case #02492402. Use the operation ID and its reviewed baseline as the starting points for read-only lookups of the target's version details and Cloudflare audit history. Keep account identifiers, token information and raw logs on Windows.
2. Require provider evidence that directly links the original request or its operation tag to the exact resulting immutable version. A Cloudflare support trace may help if it can link a recorded request or Ray ID to that version. The recorded audit event, binding presence, timestamp proximity and 100% traffic do not establish this link. [Cloudflare audit logs](https://developers.cloudflare.com/fundamentals/account/account-security/audit-logs/) · [Get Worker Version](https://developers.cloudflare.com/api/workers/versions/methods/get/)
3. Keep the operation pending if the link is unavailable. If authoritative evidence turns up, document it for review. This candidate includes no manual override for an untagged operation. If staging must continue independently, propose a separate disposable Worker and binding for an owner-approved test while retaining the original journal entry.

Follow [the staging acceptance checklist](staging.md#acceptance-on-the-disposable-integration). Record status codes, operation IDs and release revisions where relevant. Keep token values, operator addresses, account configuration and private logs in the environment that owns them.

## Pass work between chats

1. Open the BlackVault project root and verify your host and branch. On a checkout with no pending edits, run `git pull --ff-only` on the active branch so the chat reads the current handoff.
2. At the end of a session, update **Current handoff** with the next owner, action, known results and any blockers. Commit the handoff on the active feature branch. Review the diff before pushing to the public repository.
3. Open the destination client, pull the branch, and paste the appropriate prompt below. Git carries the handoff and code between sessions.

**Paste into ChatGPT Desktop on Windows**

> Work in the local Windows clone of https://github.com/bcummings30044/BlackVault. Select This computer and verify the shell is on Windows. Read AGENTS.md and docs/handoff.md on the active feature branch. Perform the Windows-owned steps and record the non-sensitive results and next Ubuntu1 action in the handoff. Prompt for any required credential locally.

**Paste into VS Code on Ubuntu1**

> In VS Code Remote SSH on Ubuntu1, open /home/madness/work/blackvault. Read AGENTS.md and docs/handoff.md on the active feature branch. Perform the Ubuntu1-owned steps and record results and the next Windows action in the handoff. Use fixture data for local mutation tests and the dashboard’s read-only identity for live metadata.

## Optional Desktop connection to Ubuntu1

ChatGPT Desktop can add the `ubuntu1` SSH host under **Settings → Connections → SSH**, then open `/home/madness/work/blackvault` as a remote project. Keep the local Windows clone as its own Desktop project. Each Desktop chat uses the shell, browser and permissions for its selected run location. Desktop can hand off eligible chats between matching saved Git projects. Use that transfer for ordinary development chats. Keep the privileged Windows chat on the workstation and pass its non-sensitive results through this file. We use the Git handoff for the Windows Desktop and remote VS Code sessions because direct chat sync between these two environments has yet to be verified. [OpenAI remote connections](https://learn.chatgpt.com/docs/remote-connections#connect-to-an-ssh-host) · [IDE extension sync](https://learn.chatgpt.com/docs/developer-settings#ide-extension-sync)
