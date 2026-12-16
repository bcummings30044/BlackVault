# Black Vault agent guidance

At the start of a task, confirm the machine where the shell actually runs, the repository root, and the active Git branch. Read [the current handoff](docs/handoff.md), [the workflow](docs/workflow.md), and the active feature's specification and handoff.

| Run location | Work that belongs there |
|---|---|
| **Windows trusted workstation · ChatGPT Desktop · This computer** | Operator browser sessions, Cloudflare Access changes, Wrangler authentication and deployment, secret entry, and live credential-operation checks. |
| **Ubuntu1 · VS Code Remote SSH · `/home/madness/work/blackvault`** | Repository changes, local fixture tests, the inventory dashboard, Ubuntu service configuration, and unauthenticated endpoint checks. The dashboard's Cloudflare identity has read-only metadata access. |

Keep Cloudflare deploy and write authorization, application secret values, and privileged browser sessions on the trusted side. The shared Git branch and [handoff](docs/handoff.md) carry approved project files, non-sensitive outcomes, and the next task. The Black Vault repository is public.

When a task belongs on the other machine, finish any independent work on the current machine, then record the next action and target in the handoff. Attribute evidence to whoever ran the check and distinguish configured state from live verification. Use the current feature PR for the handoff while the feature is in progress. Review the diff before committing and keep local settings and credentials out of shared files.
