import { clearCookie, readCookie, refreshWithRetry, SESSION_COOKIE, workosClient } from "../../lib/workos.js";

export async function onRequestGet({ request, env }) {
  let location = new URL("/", request.url).toString();
  const sessionData = readCookie(request, SESSION_COOKIE);

  if (sessionData) {
    try {
      const session = workosClient(env).userManagement.loadSealedSession({
        sessionData,
        cookiePassword: env.WORKOS_COOKIE_PASSWORD
      });
      let current = await session.authenticate();
      // An expired access token still belongs to a live WorkOS session. Refresh it so the
      // logout URL can be built and WorkOS ends that session too, not just this cookie.
      if (!current.authenticated && current.reason === "invalid_jwt") {
        current = await refreshWithRetry(session);
      }
      if (current.authenticated) location = await session.getLogoutUrl();
    } catch {
      // Clearing the local cookie still ends the local session.
    }
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: location,
      "Cache-Control": "no-store",
      "Set-Cookie": clearCookie(SESSION_COOKIE, request)
    }
  });
}
