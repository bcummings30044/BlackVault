import { OperationError } from "./cloudflare.mjs";

const encode = (value) => new TextEncoder().encode(value);
const hex = (bytes) => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
const bytes = (value) => Uint8Array.from(value.match(/../g), (pair) => Number.parseInt(pair, 16));
const hexKey = /^[0-9a-f]{64}$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const scope = (binding, operation) => encode(JSON.stringify(["black-vault/credential-health/v1", binding, operation]));
const challengeInput = (challenge, version) => encode(JSON.stringify([challenge, version]));

async function hmac(key, usage) {
  return crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, [usage]);
}

async function operationKey(value, binding, operation) {
  return crypto.subtle.sign("HMAC", await hmac(encode(value), "sign"), scope(binding, operation));
}

export async function proveCredential(value, binding, operation, challenge, version) {
  if (typeof value !== "string" || !value || !uuid.test(operation) || !hexKey.test(challenge) || !version) {
    return null;
  }
  const key = await hmac(await operationKey(value, binding, operation), "sign");
  return { version, mac: hex(await crypto.subtle.sign("HMAC", key, challengeInput(challenge, version))) };
}

function proofService(env, target) {
  const service = target.proofBinding && env[target.proofBinding];
  if (typeof service?.prove !== "function" || !hexKey.test(env.CREDENTIAL_HEALTH_KEY ?? "")) {
    throw new OperationError("Exact credential health verification is not configured.", 503);
  }
  return service;
}

async function wrappingKey(env, usage) {
  return crypto.subtle.importKey("raw", bytes(env.CREDENTIAL_HEALTH_KEY), "AES-GCM", false, [usage]);
}

export async function prepareCredentialProof(env, target, operation, value) {
  proofService(env, target);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: scope(target.binding, operation) },
    await wrappingKey(env, "encrypt"),
    await operationKey(value, target.binding, operation),
  );
  return hex(iv) + hex(ciphertext);
}

export async function verifyCredentialProof(env, target, event) {
  if (!/^[0-9a-f]{120}$/.test(event.credentialProof ?? "")) {
    throw new OperationError("The operation has no exact credential health verification record.");
  }
  const service = proofService(env, target);
  try {
    const iv = bytes(event.credentialProof.slice(0, 24));
    const key = await hmac(await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: scope(target.binding, event.id) },
      await wrappingKey(env, "decrypt"), bytes(event.credentialProof.slice(24)),
    ), "verify");
    const challenge = hex(crypto.getRandomValues(new Uint8Array(32)));
    const proof = await service.prove(event.id, challenge);
    if (proof?.version === event.version && hexKey.test(proof.mac ?? "") &&
        await crypto.subtle.verify("HMAC", key, bytes(proof.mac), challengeInput(challenge, event.version))) {
      return;
    }
  } catch {
    // Keep RPC and cryptographic failures out of the event journal.
  }
  throw new OperationError("Exact credential health could not be verified for the attributed Worker version.");
}
