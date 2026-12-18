---
id: OPS-001
title: Cloudflare Credential Management
status: approved
version: 0.2.0
---

# OPS-001 — Cloudflare Credential Management

## Goal

Give the operator a repeatable browser workflow for creating, rotating, assigning and verifying Cloudflare-backed credentials.

## Context

MagicFinder uses a provider key stored in a Cloudflare Worker and uses Cloudflare Access to authenticate callers of that Worker. Ubuntu is within the existing threat model. Cloudflare lists Worker secret binding names and types. Changing a Worker secret creates a version, so the workflow must distinguish a saved change from a verified deployment. [Worker secret inventory](https://developers.cloudflare.com/api/workers/secrets/methods/list/) · [Worker versions and deployments](https://developers.cloudflare.com/workers/versions-and-deployments/)

## Scope

Manage secret bindings and Service Auth assignments for explicitly registered application integrations. Use MagicFinder as the first integration. The operator supplies a replacement key issued by the upstream provider. Application assignments grant a registered app access to a Worker capability through an explicit Service Auth policy. App onboarding, issuer-side key issuance, and deleting credentials are outside the first release.

## General functional diagram

```mermaid
flowchart LR
    C[Cloudflare metadata and verification] --> I[Ubuntu inventory dashboard]
    O[Operator on trusted device] --> I
    O --> A[Independent Cloudflare admin page]
    A --> W[Cloudflare Workers and Access APIs]
    W --> C
```

## Feature narrative

An operator inspects credentials, applications, and recent changes on Ubuntu. To make a change, they open the independent admin site, authenticate, select a registered target, review the exact operation and apply it. Black Vault checks the resulting configuration and records the outcome.

## Roles

| Role | Purpose |
|---|---|
| Operator | Reviews inventory and initiates approved changes from a trusted device. |
| Ubuntu dashboard | Shows metadata, assignments and operation status. |
| Cloudflare administration service | Authorizes operator actions, validates targets and applies permitted changes. |
| Registered application | Invokes the permitted Worker capability with its own scoped identity. |

## Workflows

1. Open inventory and refresh verified metadata. Inspect each credential's Worker, binding, assignment and verification state.
2. Open the independently hosted admin page. Select **Create credential** or **Rotate credential**, pick a registered target and enter the new value. Review the operation, apply it, then inspect verification.
3. Choose **Assign application**, select a credential and an eligible registered app, review the target policy and apply the assignment. Verify the actual Service Auth entry and permitted capability.
4. Review activity. If a mutation's outcome is uncertain, reconcile the provider state before repeating the mutation.

## Functional requirements

### FR-001 — Inventory and refresh

Show searchable credential names, Workers, application assignments, freshness and verification status. Report incomplete refreshes and drift without presenting stale metadata as newly verified.

### FR-002 — Create and rotate

Create an allowed binding when absent, or update an existing binding with a supplied value. Show the target and expected deployment impact before applying. Confirm the expected Worker version and perform the configured application health check before reporting success.

### FR-003 — Assign applications

Grant an eligible registered application access to the credential's Worker capability through an explicit, allowlisted Service Auth rule. Leave unrelated policy rules intact. Report an existing assignment without duplicating it. Confirm the effective rule and capability after changing it.

### FR-004 — Track operations and failures

Record a unique operation ID, target, action, operator identity in the trusted audit service, and resulting state. Project only necessary metadata to Ubuntu. Distinguish applied, verified and uncertain outcomes. A repeated submission must never blindly duplicate an uncertain mutation.

### FR-005 — MagicFinder exact credential verification

The MagicFinder quote Worker exposes a named private service-binding entrypoint for Black Vault. It proves the exact stored bytes of `MANA_POOL_CREDENTIAL` for a fresh challenge and reports its own runtime version. The existing quote path, Access policy, limiter and serialized credential format remain compatible. The admin service verifies the attributed Worker version and quote capability before reporting a credential change as verified.

## Nonfunctional requirements

Keep secret entry, authorization, mutation credentials, privileged code deployment and authoritative audit records off Ubuntu. Require a named operator session at the admin origin and validate authorization server-side. Use independent, scoped Cloudflare API identities for Worker and Access operations. Exclude secret values and authorization material from logs, history, exports and metadata. The dashboard and admin UI support keyboard use and phone layouts.

## Interfaces

The dashboard consumes a metadata-only view. The independent admin service owns a registered target map, the mutation interface and verification. A metadata refresh reads Cloudflare binding, deployment and policy state. Installed Ubuntu credentials may access only the metadata projection. The off-host operator chooses a fixed target from the trusted registration map.

## Edge cases

| Case | Expected result |
|---|---|
| Binding already exists on create or vanished on rotate | Report the conflict and prompt for refreshed state. |
| Assignment already exists | Report the existing access without creating a duplicate rule. |
| Cloudflare returns a timeout after a possible write | Reconcile the deployment or policy state before offering a retry. |
| Deployment health check fails | Show the applied version and failed verification outcome. |
| Inventory provider is temporarily unavailable | Keep the last successful metadata snapshot and mark it stale or incomplete. |

## Rules

The operator explicitly confirms each write. The registered-app map limits targets and eligible assignments.

## Defined rules

| ID | Rule | Status |
|---|---|---|
| BLCKVLT-OPS-001-001 | Secret values and Cloudflare write credentials stay off Ubuntu. | Proposed |
| BLCKVLT-OPS-001-002 | An assignment grants a registered application permission to invoke a Worker capability. | Proposed |
| BLCKVLT-OPS-001-003 | A change is verified only after checking the resulting provider state and configured application behavior. | Proposed |
| BLCKVLT-OPS-001-004 | Historical and exported metadata excludes secret values and authorization material. | Proposed |

## Acceptance criteria

### AC-001 — Inventory

Load an inventory with assigned and unassigned credentials. Search by credential, Worker and application. Refresh after a simulated provider change, then simulate a failed refresh and verify the previous snapshot is flagged as stale. Traces to FR-001.

### AC-002 — Create and rotate

Create a missing binding and rotate it with a second synthetic value. Verify the version advances, the exact target is shown in the review, duplicate create fails, and neither value appears in dashboard output, activity or storage. Traces to FR-002 and FR-004.

### AC-003 — Assign

Assign an eligible app twice and verify one effective assignment. Attempt to assign an unregistered or ineligible target and verify it is rejected. Verify that unrelated assignments are preserved. Traces to FR-003.

### AC-004 — Privilege boundary and verification

Attempt a write through the Ubuntu origin and verify it is rejected. Check that stale reviews cannot silently change a target and that health failures are visible. With a disposable Cloudflare staging integration, demonstrate independent authentication, scoped permissions, full verification and no secret-value exposure on the Ubuntu origin. Traces to FR-002 through FR-004.

### AC-005 — MagicFinder verifier and quote compatibility

In an authorized isolated integration, verify initial and rotated serialized credentials. Reject the incorrect and prior values, a reused proof, and a proof from a different version. Confirm the authenticated Sol Ring quote meets its existing response contract, unauthorized requests are denied, and the verifier is accessible only through the named binding. Rehearse rollback before production deployment. Traces to FR-005.

## Assumptions

The first production account, admin hostname, registered Worker and Access policy identifiers, and approved health checks will be supplied through trusted configuration at staging. Black Vault starts with MagicFinder's existing Worker-secret model.

## Approval

The owner selected the dedicated Cloudflare Worker design and supplied the project code BLCKVLT. The owner approved v0.1.0 at `e43bb97` on 2026-12-15 with ADAP and requested deployment and feature processing.

On 2026-12-16, the owner confirmed ADAP for the accepted v0.1.0 candidate at `4c916644ee394c69f431a69f04d19a1000a6ecaf`. Production deployment belongs to the trusted Windows workstation. Keep the original pending Create and support case #02492402 on hold.

On 2026-12-18, the owner gave ADAP for the v0.2.0 credential manager candidate at Black Vault revision `947ba7471432812733d90468c012998412ad1988` and MagicFinder verifier revision `7aed738d2ee44ac461a99b8940bc16dcd8b70aa4`. The trusted Windows workstation owns isolated Cloudflare acceptance and the rollback rehearsal. Production rollout requires successful isolated acceptance and separate authorization.
