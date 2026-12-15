export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname !== "/health" || request.method !== "GET" || url.search) {
      return Response.json({ ok: false }, { status: 404 });
    }
    if (!env.ACCESS_AUDIENCE || ctx.access?.aud !== env.ACCESS_AUDIENCE) {
      return Response.json({ ok: false }, { status: 403 });
    }
    const ok = /^black-vault-staging-[a-z0-9-]+$/.test(env.STAGING_CREDENTIAL ?? "");
    return Response.json({ ok }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
  },
};
