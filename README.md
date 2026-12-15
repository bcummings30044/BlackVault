# Black Vault

Black Vault tracks Cloudflare credentials and application access from an Ubuntu dashboard. A separate Cloudflare administration service manages credential values and privileged changes. MagicFinder is the first planned integration.

- [Feature registry](specs/README.md)
- [Cloudflare Credential Management](<specs/OPS-001 - Cloudflare Credential Management.md>)
- [Project workflow](docs/workflow.md)
- [Windows and Ubuntu1 handoff](docs/handoff.md)

## Local review

Run `python3 -B preview.py` and open the [dashboard](http://127.0.0.1:18091/) or [admin preview](http://127.0.0.1:18092/). Each uses a different loopback origin. Both use the same synthetic provider state for the duration of the process. Restart the preview to reset its inventory.

In the admin preview, review a create, rotate or assign action and select **Apply change**. From the dashboard, select **Refresh inventory**. Use the admin's scenario selector to simulate failed verification or an inventory outage. The preview accepts operation metadata and synthesizes the effect of a credential change.

Run `python3 -B -m unittest discover -s tests -v` for local HTTP and workflow checks.

## Cloudflare staging

Use the [trusted-workstation staging guide](docs/staging.md) for the Worker, its Access policies, and the metadata dashboard connection.
