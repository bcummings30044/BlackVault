import { WorkerEntrypoint } from "cloudflare:workers";
import { proveCredential } from "./credential-health.mjs";

export { default } from "./staging-target.mjs";

export class CredentialVerifier extends WorkerEntrypoint {
  prove(operation, challenge) {
    return proveCredential(
      this.env.STAGING_CREDENTIAL, "STAGING_CREDENTIAL", operation, challenge, this.env.CF_VERSION_METADATA?.id,
    );
  }
}
