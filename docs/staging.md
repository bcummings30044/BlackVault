# Black Vault staging from a trusted workstation

The initial staging deployment uses disposable Cloudflare resources. The approved administration design keeps the deploy session, Cloudflare write tokens and the credential form outside Ubuntu1. Use a workstation clone and keep account-specific configuration out of Git.

## Configure staging

1. Sign in to Wrangler on the trusted workstation. Create two dedicated hostnames for the disposable health-check Worker and Black Vault staging. Configure Cloudflare Access before exposing routes.
2. Set up an operator-only Access application for the Black Vault hostname and a more specific Service Auth application for its `/metadata` path. Give the latter a dedicated read-only dashboard service token. Protect the staging target with a separate Access application. Register a service token for the synthetic application and create a dedicated reusable Service Auth policy attached only to the staging target. Seed that policy with the staging verification identity for the credential test. Keep the operator and metadata Access audiences distinct.
3. Deploy `worker/staging-target.mjs` to the disposable target with its `ACCESS_AUDIENCE` set. The synthetic data for this Worker uses a string beginning with `black-vault-staging-`. An approved service-token request to `/health` returns success only when the configured binding has a matching value.
4. From the repository root, copy `worker/wrangler.example.toml` to `worker/wrangler.staging.toml`. Set `ADMIN_ORIGIN`, `ADMIN_AUDIENCE`, `METADATA_AUDIENCE`, `CF_ACCOUNT_ID` and `OPERATOR_EMAILS`. Add a custom-domain route for the approved hostname. Set `TARGETS` to JSON using the structure below. Replace the placeholders with staging identifiers. The Worker ID is the UUID used by the versions API. `script` is the script name used by the bindings and deployments APIs.
5. Run `wrangler deploy --config worker/wrangler.staging.toml` from the trusted workstation. Set each binding below using the interactive `wrangler secret put NAME --config worker/wrangler.staging.toml` prompt. The release requires separate account tokens for Worker operations and Access operations.
6. Run the disposable acceptance checks below before setting up a production registration or deploying the production dashboard. Use a separate production configuration, Worker and audience.

```json
[
  {
    "name": "Black Vault staging target",
    "script": "black-vault-staging-target",
    "workerId": "WORKER_UUID",
    "binding": "STAGING_CREDENTIAL",
    "accessApp": "TARGET_ACCESS_APPLICATION_UUID",
    "policyId": "DEDICATED_SERVICE_AUTH_POLICY_UUID",
    "health": {
      "url": "https://staging-target.example.com/health",
      "tokenBinding": "STAGING_HEALTH_ACCESS"
    },
    "apps": [
      {
        "name": "Staging application",
        "tokenId": "APPLICATION_SERVICE_TOKEN_UUID",
        "health": {
          "url": "https://staging-target.example.com/health",
          "tokenBinding": "STAGING_APPLICATION_ACCESS"
        }
      }
    ]
  }
]
```

| Secret binding | Purpose |
|---|---|
| `CF_WORKERS_TOKEN` | Account API token with Editor scope for the disposable target Worker. |
| `CF_ACCESS_TOKEN` | Account API token with Access application and policy permissions for the staging account. |
| `STAGING_HEALTH_ACCESS` | JSON object with `id` and `secret` for the target's existing verification identity. |
| `STAGING_APPLICATION_ACCESS` | JSON object with `id` and `secret` for the application being assigned. |

A registered application receives permission to call the target capability. The application's verification service token is distinct from the Ubuntu dashboard metadata token. For a production capability that requires a POST probe, configure `health.body` with the approved JSON probe and `health.resultKey` with a required successful response property.

## Automate the two admin Access applications

After the two reusable policies exist, the staging Access helper can repair the admin hostname and set up its metadata path in one run. Supply an account API token with **Access: Apps and Policies Edit** through standard input on the trusted workstation. It reads the existing applications and policies, restores the operator policy to the root hostname and attaches the metadata policy only to the separate path. It verifies the resulting applications and prints their distinct audiences. It rejects ambiguous names or unexpected applications and policies.

From the workstation's local repository clone in PowerShell, supply the account ID and staging hostname when prompted.

```powershell
& {
    $account = Read-Host 'Cloudflare account ID'
    $hostname = Read-Host 'Black Vault staging admin hostname'
    $credential = [pscredential]::new('cloudflare', (Read-Host 'Cloudflare Access API token' -AsSecureString))
    $credential.GetNetworkCredential().Password | node .\tools\configure-staging-access.mjs $account $hostname
}
```

The helper uses the existing policies named **Black Vault Staging Operator** and **Black Vault Staging Metadata Endpoint**. The existing admin application is named `blackvault-admin-staging`. The metadata application is matched by its destination or named `blackvault-metadata-staging` when created.

## Automate the admin Worker deployment

Once Access is configured and the disposable target is reachable, run the deployment helper from the Windows workstation. It reads the three Access applications, finds the target Worker ID and prepares the admin configuration. Wrangler uses the workstation's existing login to deploy the admin Worker. Wrangler receives runtime secrets through standard input. The helper saves only the non-secret build configuration in its temporary directory.

The command prompts for the operator email from an explicit Include rule on the admin Access policy and the scoped **Access: Apps and Policies Edit** token, a separate **Workers Editor** API token scoped to the staging target Worker, and the **Black Vault Staging Health** service token. The optional staging application service token is used only for assignment acceptance. Its UUID is different from the Client ID.

```powershell
& {
    function Read-Hidden([string]$Prompt) {
        [pscredential]::new('cloudflare', (Read-Host $Prompt -AsSecureString)).GetNetworkCredential().Password
    }
    $settings = @{
        account = Read-Host 'Cloudflare account ID'
        adminHost = Read-Host 'Black Vault admin staging hostname'
        targetHost = Read-Host 'Black Vault target staging hostname'
        operatorEmail = Read-Host 'Cloudflare Access operator email'
        accessToken = Read-Hidden 'Cloudflare Access API token'
        workersToken = Read-Hidden 'Cloudflare staging Worker API token'
        health = @{
            id = Read-Host 'Staging Health Client ID'
            secret = Read-Hidden 'Staging Health Client Secret'
        }
    }
    $settings.applicationTokenId = Read-Host 'Test application service token UUID (optional for first deployment)'
    if ($settings.applicationTokenId) {
        $settings.application = @{
            id = Read-Host 'Test application Client ID'
            secret = Read-Hidden 'Test application Client Secret'
        }
    }
    $settings | ConvertTo-Json -Depth 4 -Compress | node .\tools\deploy-staging.mjs
}
```

After deploy, attach the admin staging hostname as a custom domain on the `black-vault-staging` Worker. Keep the existing Access protections in place. Register a distinct test application token before running assignment acceptance.

## Acceptance on the disposable integration

- Confirm a browser without an operator session is denied. Confirm a metadata service token receives only `/metadata` and cannot access or submit the operator forms.
- Create `STAGING_CREDENTIAL` with `black-vault-staging-first`. Rotate it with `black-vault-staging-second`. For each operation, confirm the tagged version serves 100% of traffic and the health check passes. Black Vault stages the tagged version and records the ID returned by the version PATCH. It promotes that exact immediate successor only while the reviewed baseline still serves all traffic. If verification pauses, inspect the provider state and select **Check provider state** before continuing. Advance the release after confirming this behavior.
- Assign the registered staging application. Confirm an unrelated Access rule remains intact, the specific service token is the one granted access, the application probe succeeds, and a duplicate request creates no extra policy.
- Submit a change from an already consumed review and confirm it fails. Reconcile an unresolved write using **Check provider state**. Verify that this action performs reads and health checks only.
- Verify the audit record on the independent admin page. Verify the Ubuntu dashboard response contains only projected metadata and marks failed refreshes stale. Record operation IDs and status while excluding secret values, account tokens and operator addresses from evidence.

## Ubuntu dashboard configuration

Serve `dashboard.py` behind the approved Ubuntu HTTPS access layer. Pass `--admin-origin` the staging or production Cloudflare origin and `--dashboard-origin` the browser-visible dashboard origin. The local listener is loopback by default. Preserve the browser-visible Host in a reverse proxy. Supply the files `metadata-client-id` and `metadata-client-secret` through systemd credentials. These files contain only the dashboard's metadata service identity.

[Cloudflare Access for Workers](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) · [Worker roles](https://developers.cloudflare.com/workers/authorization/workers/) · [Worker deployments](https://developers.cloudflare.com/workers/versions-and-deployments/)
