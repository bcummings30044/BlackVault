# Progress

The owner selected an independently hosted Cloudflare admin service and designated Ubuntu1 for the dashboard. Black Vault uses project code BLCKVLT. The first specification describes the MagicFinder integration and the separation of privileged operations. TASK-001 is next.

The specification is published in [draft PR #1](https://github.com/bcummings30044/BlackVault/pull/1). The dashboard at `http://127.0.0.1:18091/` and independent admin preview at `http://127.0.0.1:18092/` passed synthetic acceptance. Review v0.1.0 before TASK-003. Cloudflare staging and deployment are pending.

The owner approved v0.1.0 at `e43bb97` on 2026-12-15 with ADAP. TASK-003 is next. Staging requires a trusted off-host environment and a disposable Cloudflare integration.

The owner selected their trusted workstation for live staging. The staging candidate includes the separate admin form, a Cloudflare API adapter, persistent operation records, and the Ubuntu metadata reader. The candidate passed local tests and a Wrangler dry run. The Access assignment uses a dedicated reusable Service Auth policy attached to one registered application. TASK-003B requires the off-host setup and authorized staging resources described in the [staging guide](../../docs/staging.md). Production deployment is pending live acceptance.
