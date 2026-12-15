import {
  AUTH_STATE_COOKIE,
  callbackUrl,
  canonicalOrigin,
  clearCookie,
  linkVerifiedUser,
  readCookie,
  RESTARTED_STATE_SUFFIX,
  sessionCookie,
  workosClient
} from "../../lib/workos.js";

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const origin = canonicalOrigin(request, env);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") || "";
  const expectedState = readCookie(request, AUTH_STATE_COOKIE);
  const clearState = clearCookie(AUTH_STATE_COOKIE, request);
  const fail = (reason) => redirect(`${origin}/?auth_error=${reason}`, [clearState]);

  if (url.searchParams.get("error")) return fail("denied");
  if (!code) return fail("signin_failed");

  if (!state || !expectedState || state !== expectedState) {
    // Sign-ins that start on WorkOS's side, such as from an invitation email, return without
    // this browser's state. Their code is never used; one fresh sign-in starts instead, and
    // WorkOS finishes it without asking again because the person just signed in there.
    if (state.endsWith(RESTARTED_STATE_SUFFIX)) return fail("retry");
    return redirect(`${origin}/api/auth/login?restart=1`, [clearState]);
  }

  try {
    const result = await workosClient(env).userManagement.authenticateWithCode({
      clientId: env.WORKOS_CLIENT_ID,
      code,
      ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
      userAgent: request.headers.get("User-Agent") || undefined,
      session: {
        sealSession: true,
        cookiePassword: env.WORKOS_COOKIE_PASSWORD
      }
    });

    if (!result.user?.emailVerified) return fail("verify_email");
    const linked = await linkVerifiedUser(env.DB, env, result.user);
    if (!linked?.userId) return fail("unavailable");

    return redirect(new URL("/", callbackUrl(request, env)).toString(), [
      sessionCookie(result.sealedSession, request),
      clearState
    ]);
  } catch {
    return fail("signin_failed");
  }
}

function redirect(location, cookies = []) {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 302, headers });
}
