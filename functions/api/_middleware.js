import { readCookie, refreshWithRetry, SESSION_COOKIE, sessionCookie, workosClient } from "../lib/workos.js";

const PROTECTED_PATH = /^\/api\/(applications|resume-records|resume-sources|analyze|resume-writer|admin\/outreach|admin\/invite|admin\/resume-writer-codes)\/?$/;

export async function onRequest(context) {
  const blocked = rejectCrossSiteMutation(context.request);
  if (blocked) return blocked;
  return withFreshSession(context);
}

// Browser mutations of private candidate data must originate from this site.
// CORS alone does not prevent a request from changing server state.
function rejectCrossSiteMutation(request) {
  const url = new URL(request.url);
  if (!PROTECTED_PATH.test(url.pathname) || ['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return null;
  const origin = request.headers.get('Origin');
  const site = request.headers.get('Sec-Fetch-Site');
  if ((origin !== null && origin !== url.origin) || site === 'cross-site' || site === 'same-site') {
    return Response.json({error: 'This action must be submitted from SagittaIQ.'}, {status: 403});
  }
  return null;
}

// WorkOS access tokens expire after a few minutes. When one has, renew it here, hand the
// route the renewed session, and send the browser the new cookie, so every API keeps
// working after a laptop sleeps or a tab sits in the background.
async function withFreshSession({ request, env, next }) {
  if (new URL(request.url).pathname.startsWith('/api/auth/')) return next();
  const renewed = await renewExpiredSession(request, env);
  if (!renewed) return next();

  const headers = new Headers(request.headers);
  headers.set('Cookie', replaceCookie(request.headers.get('Cookie') || '', SESSION_COOKIE, renewed));
  const response = await next(new Request(request, { headers }));
  const updated = new Response(response.body, response);
  updated.headers.append('Set-Cookie', sessionCookie(renewed, request));
  return updated;
}

export async function renewExpiredSession(request, env) {
  if (!env?.WORKOS_API_KEY || !env?.WORKOS_CLIENT_ID || !env?.WORKOS_COOKIE_PASSWORD) return null;
  const sessionData = readCookie(request, SESSION_COOKIE);
  if (!sessionData) return null;
  try {
    const session = workosClient(env).userManagement.loadSealedSession({
      sessionData,
      cookiePassword: env.WORKOS_COOKIE_PASSWORD
    });
    const current = await session.authenticate();
    if (current.authenticated || current.reason !== 'invalid_jwt') return null;
    const result = await refreshWithRetry(session);
    return result?.authenticated && result.sealedSession ? result.sealedSession : null;
  } catch {
    // The route still checks the session and answers 401 if it is not valid.
    return null;
  }
}

function replaceCookie(header, name, value) {
  const others = header.split(';').map((part) => part.trim()).filter((part) => part && !part.startsWith(`${name}=`));
  return [...others, `${name}=${encodeURIComponent(value)}`].join('; ');
}
