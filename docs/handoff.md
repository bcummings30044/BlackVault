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
| Branch | `feature/credential-management`. Ubuntu1 fast-forwarded to the Windows handoff at `bdb335c` before making the local changes below. Use the current PR head. |
| Confirmed by the operator | The staging target and both admin Access applications were saved. The root uses **Allow** and `/metadata` uses **Service Auth**. The authenticated disposable target returned HTTP 503 before its dummy credential was created. |
| Verified from Ubuntu1 | An unauthenticated GET returned HTTP 302 on the admin root, HTTP 403 on `/metadata`, and HTTP 403 on the target health endpoint. These results show the endpoints respond to unauthenticated requests. |
| Verified on Windows, 2026-12-15 | Staging fixes recorded in `ebd1a16`. The signed-in operator opened the admin page and submitted a create review. Anonymous root and metadata requests returned 302 and 403. The metadata identity read fresh inventory after the fetch fix and was denied at the root and on POST to review and metadata. The subsequent form fix kept the strict Origin check. |
| Blocker | One synthetic Create was applied. Wrangler shows the new target version serving 100% with no visible tag. Read-only reconciliation could not match the version to the operation. The UI did not display the operation ID. Health and attribution remain unverified. Do not replay Create, clear pending state or Rotate. |
| Verified locally on Ubuntu1 | A fixture reproduced the missing-tag case with a new version already serving 100% of traffic. Reconciliation retained the pending Create, issued only reads and left verification unset. The dashboard fixture retained the pending status and operation ID after a simulated refresh timeout. The admin history now exposes the operation ID and reviewed Worker version. |
| Next owner | **Windows · ChatGPT Desktop** |
| Next action | Preserve the existing Durable Object and pending Create. Use the operation ID, reviewed Worker version and observation time to look for a read-only Cloudflare audit or version record that explicitly ties the secret write to an exact Worker version. Share only non-sensitive evidence. Keep the operation pending while attribution remains unresolved. |
| Pending | Review the diagnostic change before deploying it to the existing staging admin Worker. Require exact attribution, full traffic and successful health before any Rotate. Assignment still needs a distinct test application identity. Production remains pending. |

The bulk secret endpoint returns binding metadata and accepts optional version tags. Cloudflare version metadata can expose the tag. A live version ID, binding name or timestamp alone establishes observation without operation attribution. An audit record that explicitly associates the original API write with an exact version would support review. Keep the hold in place if that evidence is unavailable. [Bulk secret API](https://developers.cloudflare.com/api/workers/secrets/methods/bulk-edit/) · [Worker version API](https://developers.cloudflare.com/api/workers/versions/latest/methods/get/) · [Cloudflare audit logs](https://developers.cloudflare.com/fundamentals/account/account-security/audit-logs/)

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
