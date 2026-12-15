const API = "https://api.cloudflare.com/client/v4/accounts";
const id = /^[a-f0-9-]{32,36}$/i;
const script = /^[a-z0-9_][a-z0-9_-]*$/;
const bindingName = /^[A-Z_][A-Z0-9_]*$/;

export class OperationError extends Error {
  constructor(message, status = 409) {
    super(message);
    this.status = status;
  }
}

export class RejectedWrite extends OperationError {}

export function configuration(env) {
  const targets = JSON.parse(env.TARGETS ?? "[]");
  if (!id.test(env.CF_ACCOUNT_ID ?? "") || !Array.isArray(targets) || !targets.length) {
    throw new OperationError("Registered targets are unavailable.", 503);
  }
  for (const target of targets) {
    const valid = typeof target.name === "string" && typeof target.script === "string" && script.test(target.script) &&
      id.test(target.workerId) && bindingName.test(target.binding) &&
      id.test(target.accessApp) && id.test(target.policyId) && Array.isArray(target.apps) && target.apps.every((app) =>
        typeof app.name === "string" && id.test(app.tokenId) && validHealth(app.health)
      );
    if (!valid || !validHealth(target.health)) {
      throw new OperationError("A registered target is incomplete.", 503);
    }
  }
  if (new Set(targets.map(({ binding }) => binding)).size !== targets.length) {
    throw new OperationError("Registered credential names must be unique.", 503);
  }
  return targets;
}

function validHealth(health) {
  if (!health || typeof health.tokenBinding !== "string") return false;
  try {
    const url = new URL(health.url);
    return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}

export class Cloudflare {
  constructor(env, fetcher = globalThis.fetch.bind(globalThis)) {
    this.env = env;
    this.fetch = fetcher;
  }

  async request(path, { method = "GET", body, access = false } = {}) {
    const token = access ? this.env.CF_ACCESS_TOKEN : this.env.CF_WORKERS_TOKEN;
    if (!token) throw new OperationError("Cloudflare API access is not configured.", 503);
    const response = await this.fetch(`${API}/${this.env.CF_ACCOUNT_ID}${path}`, {
      method, redirect: "manual", signal: AbortSignal.timeout(12000),
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status >= 300 && response.status < 400) {
      throw new OperationError("Cloudflare API returned an unexpected redirect.", 502);
    }
    const data = await response.json();
    if (!response.ok || data.success !== true) {
      const definitive = method !== "GET" && data.success === false &&
        [400, 401, 403, 404, 422].includes(response.status);
      const ErrorType = definitive ? RejectedWrite : OperationError;
      throw new ErrorType(`Cloudflare API rejected the operation (HTTP ${response.status}).`, 502);
    }
    return data.result;
  }

  async latest(target) {
    const version = await this.request(`/workers/workers/${target.workerId}/versions/latest`);
    if (!id.test(version?.id ?? "")) throw new OperationError("Cloudflare did not identify the Worker version.", 502);
    return version;
  }

  async active(target) {
    const result = await this.request(`/workers/scripts/${target.script}/deployments`);
    const versions = result?.deployments?.[0]?.versions;
    if (!Array.isArray(versions)) throw new OperationError("Worker deployment state is unavailable.", 502);
    return versions.map(({ version_id, percentage }) => ({ version_id, percentage }));
  }

  async policies(target) {
    const app = await this.request(`/access/apps/${target.accessApp}`, { access: true });
    if (!Array.isArray(app?.policies)) throw new OperationError("Access policy state is unavailable.", 502);
    return app.policies;
  }

  async inspect(target) {
    const [secrets, version, versions, policies] = await Promise.all([
      this.request(`/workers/scripts/${target.script}/secrets`),
      this.latest(target), this.active(target), this.policies(target),
    ]);
    if (!Array.isArray(secrets)) throw new OperationError("Worker bindings are unavailable.", 502);
    return {
      exists: secrets.some(({ name, type }) => name === target.binding && type === "secret_text"),
      version: version.id, active: versions,
      applications: target.apps.filter((app) => this.assigned(policies, app)).map(({ name }) => name),
    };
  }

  assigned(policies, app) {
    return policies.some((policy) => policy.decision === "non_identity" &&
      !policy.exclude?.length && !policy.require?.length &&
      policy.include?.some((rule) => rule.service_token?.token_id === app.tokenId));
  }

  async assign(target, app) {
    const policies = await this.policies(target);
    if (!policies.some(({ id }) => id === target.policyId)) {
      throw new OperationError("The registered policy is not attached to this application.");
    }
    const path = `/access/policies/${target.policyId}`;
    const policy = await this.request(path, { access: true });
    const simple = policy?.app_count === 1 && policy.decision === "non_identity" &&
      Array.isArray(policy.include) && policy.include.every((rule) =>
        Object.keys(rule).length === 1 && id.test(rule.service_token?.token_id ?? "")
      ) && !policy.require?.length && !policy.exclude?.length && !policy.approval_required &&
      !policy.isolation_required && !policy.purpose_justification_required && !policy.mfa_config;
    if (!simple) throw new OperationError("The registered Service Auth policy must be dedicated to this application.");
    if (this.assigned([policy], app)) return;
    await this.request(path, {
      method: "PUT", access: true,
      body: {
        name: policy.name, decision: policy.decision, session_duration: policy.session_duration,
        include: [...policy.include, { service_token: { token_id: app.tokenId } }],
      },
    });
  }

  async changeSecret(target, value, operation) {
    await this.request(`/workers/scripts/${target.script}/secrets-bulk`, {
      method: "PATCH",
      body: {
        secrets: { [target.binding]: { name: target.binding, text: value, type: "secret_text" } },
        version_tags: { "workers/tag": operation },
      },
    });
  }

  async taggedVersion(target, operation, before) {
    const latest = await this.latest(target);
    if (latest.id === before.version) {
      throw new OperationError("The latest Worker version still matches the reviewed version.");
    }
    if (latest.annotations?.["workers/tag"] !== operation) {
      throw new OperationError(
        `Cloudflare did not identify the version created by this operation. Observed version ${latest.id} has no matching operation tag.`
      );
    }
    return latest.id;
  }

  async deploySecret(target, operation, before) {
    const version = await this.taggedVersion(target, operation, before);
    const active = await this.active(target);
    if (this.fullyActive(active, version)) return;
    if (!this.fullyActive(active, before.version)) {
      throw new OperationError("The active deployment changed while the credential was being saved.");
    }
    await this.request(`/workers/scripts/${target.script}/deployments`, {
      method: "POST", body: { strategy: "percentage", versions: [{ version_id: version, percentage: 100 }] },
    });
  }

  async verifySecret(target, operation, before) {
    const version = await this.taggedVersion(target, operation, before);
    const versions = await this.active(target);
    if (!this.fullyActive(versions, version)) {
      throw new OperationError("The credential version is not serving all traffic. Verify the Worker deployment.");
    }
    return version;
  }

  fullyActive(versions, expected) {
    return versions.length === 1 && versions[0].version_id === expected && versions[0].percentage === 100;
  }

  async verifyHealth(health) {
    const pair = JSON.parse(this.env[health.tokenBinding] ?? "null");
    if (!pair?.id || !pair?.secret) throw new OperationError("The application verification identity is not configured.");
    const headers = { "CF-Access-Client-Id": pair.id, "CF-Access-Client-Secret": pair.secret };
    if (health.body !== undefined) headers["Content-Type"] = "application/json";
    const response = await this.fetch(health.url, {
      method: health.body === undefined ? "GET" : "POST",
      body: health.body === undefined ? undefined : JSON.stringify(health.body),
      headers, redirect: "manual", signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new OperationError("Application health check failed.");
    const data = await response.json();
    if (health.resultKey ? !Object.hasOwn(data ?? {}, health.resultKey) : data?.ok !== true) {
      throw new OperationError("The application health response did not match expectations.");
    }
  }
}
