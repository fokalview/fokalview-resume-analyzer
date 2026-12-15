import { callbackUrl, canonicalOrigin, RESTARTED_STATE_SUFFIX, stateCookie, workosClient } from "../../lib/workos.js";

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const origin = canonicalOrigin(request, env);

  // The state cookie must be set on the same host the callback returns to.
  if (url.origin !== origin) {
    return redirect(`${origin}${url.pathname}${url.search}`);
  }

  try {
    const restarted = url.searchParams.get("restart") === "1";
    const state = `${crypto.randomUUID()}${restarted ? RESTARTED_STATE_SUFFIX : ""}`;
    const authorizationUrl = workosClient(env).userManagement.getAuthorizationUrl({
      provider: "authkit",
      redirectUri: callbackUrl(request, env),
      clientId: env.WORKOS_CLIENT_ID,
      screenHint: "sign-in",
      state
    });
    return redirect(authorizationUrl, stateCookie(state, request));
  } catch {
    return redirect(`${origin}/?auth_error=unavailable`);
  }
}

function redirect(location, cookie) {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  if (cookie) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 302, headers });
}
