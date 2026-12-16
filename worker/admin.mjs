import { Cloudflare, configuration, OperationError, RejectedWrite } from "./cloudflare.mjs";
import { prepareCredentialProof, verifyCredentialProof } from "./credential-health.mjs";

const actions = { create: "Create credential", rotate: "Rotate credential", assign: "Assign application" };
const headers = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "Referrer-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
};

const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]
);
const json = (body, status = 200) => Response.json(body, { status, headers });
const html = (body, status = 200) => new Response(`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Black Vault · Administration</title><link rel="stylesheet" href="/style.css">
<main><header>Black Vault</header><h1>Credential administration</h1>${body}</main></html>`,
{ status, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });

const css = `html{color-scheme:dark}body{margin:0;color:#edf4f5;background:#10171c;font:1rem/1.55 system-ui}main{max-width:56rem;padding:2rem 1.25rem;margin:auto}
header{color:#b2e3bf;font-weight:700}section,article{background:#19232a;border:1px solid #45555c;border-radius:.65rem;padding:1rem;margin:1rem 0}
label{display:grid;gap:.2rem;margin:.8rem 0}button,input,select,textarea{font:inherit;padding:.5rem;border-radius:.3rem;border:1px solid #7b969e;color:inherit;background:#222e36}
button{background:#b2e3bf;color:#14231a;cursor:pointer;font-weight:650}h1{font-size:clamp(1.75rem,5vw,2.65rem)}h2{font-size:1.15rem}p{color:#bdcdd1}a{color:#b2e3bf}`;

function landing(targets, operations) {
  const forms = targets.map((target) => `<section>
<h2>${escape(target.binding)}</h2><p>${escape(target.name)}</p>
<form method="post" action="/review">
<input type="hidden" name="binding" value="${escape(target.binding)}">
<label>Action<select name="action">${Object.entries(actions).map(([key, label]) =>
    `<option value="${key}">${label}</option>`).join("")}</select></label>
<label>Application for assignment<select name="app">
<option value="">Select an app</option>${target.apps.map(({ name }) => `<option>${escape(name)}</option>`).join("")}</select></label>
<button>Review change</button></form></section>`).join("");
  const rows = operations.map((event) => `<article>
<strong>${escape(actions[event.action])} · ${escape(event.binding)}</strong>
<p>${escape(event.status)} · ${escape(event.at)} · ${escape(event.actor)}</p>
<p>Operation ID <code>${escape(event.id)}</code></p>
${event.unresolved && event.before?.version ? `<p>Reviewed Worker version <code>${escape(event.before.version)}</code></p>` : ""}
${event.writeVersion ? `<p>Version returned by write <code>${escape(event.writeVersion)}</code></p>` : ""}
${event.version ? `<p>Worker version ${escape(event.version)}</p>` : ""}
${event.message ? `<p>${escape(event.message)}</p>` : ""}
${event.unresolved ? `<form method="post" action="/reconcile">
<input type="hidden" name="id" value="${escape(event.id)}"><button>Check provider state</button></form>` : ""}</article>`).join("");
  return html(`${forms}<section><h2>Recent changes</h2>${rows || "<p>No operations recorded.</p>"}</section>`);
}

function formFor(review, target) {
  const field = review.action === "assign" ? "" :
    '<label>Credential value<textarea name="value" autocomplete="off" spellcheck="false" required maxlength="8192"></textarea></label>';
  return html(`<section><h2>${escape(actions[review.action])}</h2>
<p>Worker ${escape(target.name)}<br>Binding ${escape(target.binding)}${review.app ? `<br>Application ${escape(review.app)}` : ""}</p>
${review.action === "assign" ? "" : "<p>This change creates a Worker version. Black Vault checks the deployed version and application health.</p>"}
<form method="post" action="/apply" autocomplete="off"><input type="hidden" name="id" value="${escape(review.id)}">
${field}<button>Apply change</button></form><p><a href="/">Cancel</a></p></section>`);
}

function result(message, status = 200) {
  return html(`<section><p role="status">${escape(message)}</p><p><a href="/">Back to administration</a></p></section>`, status);
}

async function readForm(request) {
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/x-www-form-urlencoded" ||
      !request.body) throw new OperationError("Submit the administration form.", 400);
  const reader = request.body.getReader();
  let size = 0;
  let text = "";
  const decoder = new TextDecoder();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 110000) {
      await reader.cancel();
      throw new OperationError("The administration form is too large.", 413);
    }
    text += decoder.decode(value, { stream: true });
  }
  return new URLSearchParams(text + decoder.decode());
}

const neutral = "Cloudflare state could not be verified. Check provider state before retrying.";

export class VaultState {
  constructor(state, env) {
    this.storage = state.storage;
    this.env = env;
    this.provider = new Cloudflare(env);
    this.queue = Promise.resolve();
  }

  fetch(request) {
    const job = this.queue.then(() => this.route(request));
    this.queue = job.catch(() => {});
    return job.catch((error) => result(error instanceof OperationError ? error.message : neutral, error.status ?? 503));
  }

  async events() {
    return [...(await this.storage.list({ prefix: "event:", reverse: true, limit: 20 })).values()];
  }

  async saveEvent(event, verifiedState) {
    const key = `event:${event.at}:${event.id}`;
    await this.storage.transaction(async (transaction) => {
      await transaction.put(key, event);
      if (verifiedState) await transaction.put(`verified:${event.binding}`, verifiedState);
      const pending = `pending:${event.binding}`;
      if (event.unresolved) await transaction.put(pending, key);
      else await transaction.delete(pending);
    });
  }

  async route(request) {
    const path = new URL(request.url).pathname;
    const targets = configuration(this.env);
    if (request.method === "GET" && path === "/metadata") {
      return this.metadata(targets);
    }
    const actor = request.headers.get("Black-Vault-Operator");
    if (!actor) return result("Administration requires a named operator.", 403);
    if (request.method === "GET" && path === "/") return landing(targets, (await this.events()).slice(0, 20));
    if (request.method !== "POST") return result("Page unavailable.", 404);
    const form = await readForm(request);
    if (path === "/review") return this.review(form, actor, targets);
    if (path === "/apply") return this.apply(form, actor, targets);
    if (path === "/reconcile") return this.reconcile(form, targets);
    return result("Page unavailable.", 404);
  }

  async metadata(targets) {
    const activity = (await this.events()).slice(0, 20).map(
      ({ id, action, binding, app, version, status, at }) => ({ id, action, binding, application: app, version, status, at })
    );
    try {
      const credentials = [];
      for (const target of targets) {
        const current = await this.provider.inspect(target);
        const pending = await this.storage.get(`pending:${target.binding}`);
        const recent = pending ? await this.storage.get(pending) : null;
        const expected = await this.storage.get(`verified:${target.binding}`);
        const status = recent && recent.status !== "Verified" ? recent.status :
          !expected ? (current.exists ? "Unverified" : "Binding missing") :
          (current.exists && current.version === expected.version &&
           this.provider.fullyActive(current.active, expected.version) &&
           JSON.stringify(current.applications) === JSON.stringify(expected.applications)) ? "Verified" : "Drift detected";
        credentials.push({
          binding: target.binding, worker: target.name, applications: current.applications,
          version: current.version, status,
        });
      }
      const snapshot = { credentials, activity, stale: false, checkedAt: new Date().toISOString() };
      await this.storage.put("inventory", snapshot);
      return json(snapshot);
    } catch {
      const previous = await this.storage.get("inventory");
      return json({ ...previous, credentials: previous?.credentials ?? [], activity, stale: true });
    }
  }

  async review(form, actor, targets) {
    const action = form.get("action");
    const target = targets.find(({ binding }) => binding === form.get("binding"));
    const app = action === "assign" ? target?.apps.find(({ name }) => name === form.get("app")) : null;
    if (!Object.hasOwn(actions, action) || !target || (action === "assign" && !app)) {
      throw new OperationError("Choose a registered action, binding and application.", 400);
    }
    if (await this.storage.get(`pending:${target.binding}`)) {
      throw new OperationError("Reconcile the unresolved operation before writing to this binding.");
    }
    const before = await this.provider.inspect(target);
    if (action !== "assign" && before.bindingConflict) {
      throw new OperationError("The reviewed Worker version uses this name for a non-secret binding.");
    }
    if ((action === "create" && before.exists) || (action !== "create" && !before.exists)) {
      throw new OperationError("The binding state does not match this action. Refresh the inventory.");
    }
    if (app && before.applications.includes(app.name)) return result("This application already has access.");
    if (!app && (!Number.isSafeInteger(before.versionNumber) ||
        !this.provider.fullyActive(before.active, before.version))) {
      throw new OperationError("The latest numbered version must be the only one serving traffic before updating a credential.");
    }
    const review = {
      id: crypto.randomUUID(), action, binding: target.binding, app: app?.name,
      registration: JSON.stringify(target), actor, before, expires: Date.now() + 5 * 60000,
    };
    await this.storage.put(`review:${actor}`, review);
    return formFor(review, target);
  }

  async apply(form, actor, targets) {
    const key = `review:${actor}`;
    const review = await this.storage.get(key);
    const target = targets.find(({ binding }) => binding === review?.binding);
    const app = target?.apps.find(({ name }) => name === review?.app);
    if (!review || form.get("id") !== review.id || Date.now() > review.expires ||
        !target || JSON.stringify(target) !== review.registration) {
      throw new OperationError("Review this change again before applying it.");
    }
    await this.storage.delete(key);
    const value = form.get("value");
    if ((!app && (!value?.trim() || value.length > 8192)) || (app && form.has("value"))) {
      throw new OperationError("Supply a credential value only when creating or rotating a binding.", 400);
    }
    const current = await this.provider.inspect(target);
    if (await this.storage.get(`pending:${target.binding}`) ||
        JSON.stringify(current) !== JSON.stringify(review.before)) {
      throw new OperationError("Provider state changed. Review the operation again.");
    }
    const { id, action, binding } = review;
    const event = {
      id, action, binding, app: app?.name, actor, at: new Date().toISOString(),
      before: current, registration: review.registration, status: "Outcome uncertain", unresolved: true,
    };
    if (!app) event.credentialProof = await prepareCredentialProof(this.env, target, id, value);
    await this.saveEvent(event);
    try {
      if (app) await this.provider.assign(target, app);
      else event.writeVersion = await this.provider.changeSecret(target, value, id);
      event.status = "Applied · verification pending";
      await this.saveEvent(event);
    } catch (error) {
      if (error instanceof RejectedWrite) {
        delete event.credentialProof;
        event.status = "Rejected";
        event.unresolved = false;
        event.message = error.message;
        await this.saveEvent(event);
        return result(error.message, 502);
      }
      return result("The write outcome is uncertain. Check provider state from Recent changes.", 502);
    }
    if (!app) {
      try {
        await this.provider.deploySecret(target, id, current, event.writeVersion);
      } catch {
        return result("The credential was saved. Check the Worker deployment from Recent changes.", 502);
      }
    }
    return this.verify(event, target, app);
  }

  async verify(event, target, app) {
    let verifiedState;
    try {
      const current = await this.provider.inspect(target);
      if (app) {
        if (!current.applications.includes(app.name)) throw new OperationError("Access assignment is not confirmed.");
        event.version = current.version;
      } else {
        event.version = await this.provider.verifySecret(target, event.id, event.before, event.writeVersion);
        if (current.version !== event.version) throw new OperationError("Worker version changed during verification.");
      }
      if (!current.exists) throw new OperationError("The credential binding could not be verified.");
      if (!app) await verifyCredentialProof(this.env, target, event);
      await this.provider.verifyHealth(app?.health ?? target.health);
      if (!app && !this.provider.fullyActive(await this.provider.active(target), event.version)) {
        throw new OperationError("The serving Worker version changed during the application health check.");
      }
      const previous = app ? await this.storage.get(`verified:${event.binding}`) : null;
      if (!app || previous?.version === current.version) verifiedState = current;
      delete event.credentialProof;
      event.status = "Verified";
      event.unresolved = false;
      delete event.message;
    } catch (error) {
      if (event.status !== "Outcome uncertain") event.status = "Applied · verification failed";
      event.message = error instanceof OperationError ? error.message : neutral;
    }
    await this.saveEvent(event, verifiedState);
    return result(event.message ?? "Change applied and verified.", event.unresolved ? 502 : 200);
  }

  async reconcile(form, targets) {
    const pending = await this.storage.list({ prefix: "pending:" });
    const unresolved = await Promise.all([...pending.values()].map((key) => this.storage.get(key)));
    const event = unresolved.find((entry) => entry?.id === form.get("id"));
    const target = targets.find(({ binding }) => binding === event?.binding);
    if (!event || !target || JSON.stringify(target) !== event.registration) {
      throw new OperationError("The operation cannot be reconciled with the current target configuration.");
    }
    return this.verify(event, target, target.apps.find(({ name }) => name === event.app));
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.origin !== env.ADMIN_ORIGIN || url.search) return result("Page unavailable.", 404);
    const stub = () => env.VAULT.get(env.VAULT.idFromName("black-vault"));
    if (!env.ADMIN_AUDIENCE || !env.METADATA_AUDIENCE || env.ADMIN_AUDIENCE === env.METADATA_AUDIENCE) {
      return result("Access configuration is incomplete.", 503);
    }
    if (url.pathname === "/metadata") {
      if (request.method !== "GET" || !env.METADATA_AUDIENCE || ctx.access?.aud !== env.METADATA_AUDIENCE) {
        return json({ error: "Metadata access denied." }, 403);
      }
      return stub().fetch(new Request(url));
    }
    if (!env.ADMIN_AUDIENCE || ctx.access?.aud !== env.ADMIN_AUDIENCE) {
      return result("Operator access required.", 403);
    }
    const identity = await ctx.access.getIdentity();
    const email = identity?.email?.toLowerCase();
    if (!email || !(env.OPERATOR_EMAILS ?? "").split(",").map((value) => value.trim().toLowerCase()).includes(email)) {
      return result("Operator access required.", 403);
    }
    if (request.method === "GET" && url.pathname === "/style.css") {
      return new Response(css, { headers: { ...headers, "Content-Type": "text/css; charset=utf-8" } });
    }
    if (request.method === "POST" && request.headers.get("Origin") !== url.origin) {
      return result("Submit changes from the administration page.", 403);
    }
    const internal = new Headers({ "Black-Vault-Operator": email });
    if (request.headers.has("Content-Type")) internal.set("Content-Type", request.headers.get("Content-Type"));
    return stub().fetch(new Request(request, { headers: internal }));
  },
};
