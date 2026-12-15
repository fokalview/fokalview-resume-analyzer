import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';

// Only the external WorkOS service is replaced; the sign-in routes and middleware run unchanged.
const calls = { authorize: [], codes: 0, refreshes: 0 };
const sessions = {
  valid: { auth: { authenticated: true, sessionId: 'session_valid', user: { id: 'user_1', email: 'person@example.test', emailVerified: true } } },
  expired: { auth: { authenticated: false, reason: 'invalid_jwt' }, refresh: () => ({ authenticated: true, sealedSession: 'renewed', user: { id: 'user_1' } }) },
  flaky: { auth: { authenticated: false, reason: 'invalid_jwt' }, failFirstRefresh: true, refresh: () => ({ authenticated: true, sealedSession: 'renewed-after-retry', user: { id: 'user_1' } }) },
  revoked: { auth: { authenticated: false, reason: 'invalid_jwt' }, refresh: () => ({ authenticated: false, reason: 'invalid_grant' }) }
};
let codeResult;

mock.module('@workos-inc/node', { exports: { WorkOS: class {
  userManagement = {
    getAuthorizationUrl(options) {
      calls.authorize.push(options);
      return `https://auth.example.test/authorize?state=${encodeURIComponent(options.state)}`;
    },
    async authenticateWithCode() { calls.codes += 1; return codeResult; },
    loadSealedSession({ sessionData }) {
      const spec = sessions[sessionData] || { auth: { authenticated: false, reason: 'invalid_session_cookie' } };
      let current = spec.auth;
      let failed = false;
      return {
        async authenticate() { return current; },
        async refresh() {
          calls.refreshes += 1;
          if (spec.failFirstRefresh && !failed) { failed = true; throw new Error('429 refresh contention'); }
          const result = spec.refresh ? spec.refresh() : { authenticated: false, reason: 'invalid_grant' };
          if (result.authenticated) current = { authenticated: true, sessionId: 'session_renewed', user: result.user };
          return result;
        },
        async getLogoutUrl() {
          if (!current.authenticated) throw new Error('Failed to extract session ID for logout URL');
          return `https://api.example.test/user_management/sessions/logout?session_id=${current.sessionId}`;
        }
      };
    }
  };
}}});

const login = await import('../functions/api/auth/login.js');
const callback = await import('../functions/api/auth/callback.js');
const logout = await import('../functions/api/auth/logout.js');
const middleware = await import('../functions/api/_middleware.js');

function database() {
  const sql = new DatabaseSync(':memory:');
  for (const file of readdirSync(new URL('../migrations/', import.meta.url)).sort()) {
    if (file.startsWith('0003_') || file.startsWith('0004_')) continue;
    sql.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), 'utf8'));
  }
  const prepare = (query, args = []) => ({
    bind: (...values) => prepare(query, values),
    async run() { return sql.prepare(query).run(...args); },
    async first() { return sql.prepare(query).get(...args); },
    async all() { return { results: sql.prepare(query).all(...args) }; }
  });
  return { sql, DB: { prepare } };
}
const baseEnv = { WORKOS_API_KEY: 'test', WORKOS_CLIENT_ID: 'client_test', WORKOS_COOKIE_PASSWORD: 'test-password', APPLICATION_SYNC_SALT: 'test-only' };
const get = (url, cookie = '') => new Request(url, { headers: cookie ? { Cookie: cookie } : {} });
const setCookies = (response) => response.headers.getSetCookie();

test('sign-in no longer needs the beta code cookie and starts at WorkOS with a state cookie', async () => {
  calls.authorize.length = 0;
  const response = await login.onRequestGet({ request: get('https://sagittaiq.com/api/auth/login'), env: baseEnv });
  assert.equal(response.status, 302);
  assert.match(response.headers.get('Location'), /^https:\/\/auth\.example\.test\/authorize/);
  assert.equal(calls.authorize[0].redirectUri, 'https://sagittaiq.com/api/auth/callback');
  assert.ok(setCookies(response).some((cookie) => cookie.startsWith(`wos-auth-state=${encodeURIComponent(calls.authorize[0].state)};`)));
});

test('sign-in started on another host moves to the main site first so its cookie matches the callback', async () => {
  const response = await login.onRequestGet({ request: get('https://www.sagittaiq.com/api/auth/login?restart=1'), env: baseEnv });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Location'), 'https://sagittaiq.com/api/auth/login?restart=1');
});

test('callback signs in, sets the session cookie and clears the state cookie', async () => {
  const { sql, DB } = database();
  try {
    codeResult = { user: { id: 'user_1', email: 'person@example.test', emailVerified: true }, sealedSession: 'sealed-new' };
    const response = await callback.onRequestGet({
      request: get('https://sagittaiq.com/api/auth/callback?code=abc&state=s1', 'wos-auth-state=s1'),
      env: { ...baseEnv, DB }
    });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('Location'), 'https://sagittaiq.com/');
    const cookies = setCookies(response);
    assert.ok(cookies.some((cookie) => cookie.startsWith('wos-session=sealed-new;')));
    assert.ok(cookies.some((cookie) => cookie.startsWith('wos-auth-state=;') && cookie.includes('Max-Age=0')));
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM users WHERE workos_user_id = 'user_1'").get().n, 1);
  } finally { sql.close(); }
});

test('a sign-in that started on WorkOS (invitation link) restarts once instead of failing, without using its code', async () => {
  const before = calls.codes;
  const first = await callback.onRequestGet({ request: get('https://sagittaiq.com/api/auth/callback?code=from-invite'), env: baseEnv });
  assert.equal(first.status, 302);
  assert.equal(first.headers.get('Location'), 'https://sagittaiq.com/api/auth/login?restart=1');
  assert.equal(calls.codes, before, 'an unsolicited code is never exchanged');

  const restart = await login.onRequestGet({ request: get('https://sagittaiq.com/api/auth/login?restart=1'), env: baseEnv });
  const restartedState = calls.authorize.at(-1).state;
  assert.match(restartedState, /\.restart$/);
  assert.equal(restart.status, 302);

  // If the restarted attempt still cannot match its cookie, it stops with a message instead of looping.
  const second = await callback.onRequestGet({ request: get(`https://sagittaiq.com/api/auth/callback?code=x&state=${encodeURIComponent(restartedState)}`), env: baseEnv });
  assert.equal(second.headers.get('Location'), 'https://sagittaiq.com/?auth_error=retry');
});

test('callback failures return to the home page with a readable reason, not a JSON error page', async () => {
  const denied = await callback.onRequestGet({ request: get('https://sagittaiq.com/api/auth/callback?error=access_denied'), env: baseEnv });
  assert.equal(denied.headers.get('Location'), 'https://sagittaiq.com/?auth_error=denied');

  codeResult = { user: { id: 'user_2', email: 'new@example.test', emailVerified: false }, sealedSession: 'sealed' };
  const unverified = await callback.onRequestGet({ request: get('https://sagittaiq.com/api/auth/callback?code=c&state=s2', 'wos-auth-state=s2'), env: baseEnv });
  assert.equal(unverified.headers.get('Location'), 'https://sagittaiq.com/?auth_error=verify_email');
});

test('logout with an expired access token still ends the WorkOS session', async () => {
  const response = await logout.onRequestGet({ request: get('https://sagittaiq.com/api/auth/logout', 'wos-session=expired'), env: baseEnv });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Location'), 'https://api.example.test/user_management/sessions/logout?session_id=session_renewed');
  assert.ok(setCookies(response).some((cookie) => cookie.startsWith('wos-session=;') && cookie.includes('Max-Age=0')));
});

test('logout of an already-ended session just clears the cookie', async () => {
  const response = await logout.onRequestGet({ request: get('https://sagittaiq.com/api/auth/logout', 'wos-session=revoked'), env: baseEnv });
  assert.equal(response.headers.get('Location'), 'https://sagittaiq.com/');
  assert.ok(setCookies(response).some((cookie) => cookie.startsWith('wos-session=;')));
});

test('API middleware renews an expired session, passes it to the route and returns the new cookie', async () => {
  let seenCookie = '';
  const response = await middleware.onRequest({
    request: get('https://sagittaiq.com/api/resume-records', 'theme=dark; wos-session=expired'),
    env: baseEnv,
    next: (request) => { seenCookie = request.headers.get('Cookie'); return Response.json({ ok: true }); }
  });
  assert.equal(response.status, 200);
  assert.match(seenCookie, /(^|; )wos-session=renewed($|;)/);
  assert.match(seenCookie, /theme=dark/);
  assert.ok(setCookies(response).some((cookie) => cookie.startsWith('wos-session=renewed;') && cookie.includes('HttpOnly')));
});

test('API middleware retries one failed renewal instead of signing the person out', async () => {
  let seenCookie = '';
  const response = await middleware.onRequest({
    request: get('https://sagittaiq.com/api/applications', 'wos-session=flaky'),
    env: baseEnv,
    next: (request) => { seenCookie = request.headers.get('Cookie'); return new Response('ok'); }
  });
  assert.match(seenCookie, /wos-session=renewed-after-retry/);
  assert.ok(setCookies(response).some((cookie) => cookie.startsWith('wos-session=renewed-after-retry;')));
});

test('API middleware leaves valid sessions, auth routes and signed-out requests untouched', async () => {
  const refreshes = calls.refreshes;
  for (const [url, cookie] of [
    ['https://sagittaiq.com/api/applications', 'wos-session=valid'],
    ['https://sagittaiq.com/api/auth/session', 'wos-session=expired'],
    ['https://sagittaiq.com/api/applications', '']
  ]) {
    let passed;
    const original = get(url, cookie);
    // Pages calls next() with no argument to continue with the original request.
    const response = await middleware.onRequest({ request: original, env: baseEnv, next: (request) => { passed = request || original; return new Response('ok'); } });
    assert.equal(passed.headers.get('Cookie') || '', cookie);
    assert.equal(setCookies(response).length, 0);
  }
  assert.equal(calls.refreshes, refreshes, 'no renewal was attempted');
});

test('admin invitations are protected by the same-site check', async () => {
  let called = false;
  const response = await middleware.onRequest({
    request: new Request('https://sagittaiq.com/api/admin/invite', { method: 'POST', headers: { Origin: 'https://evil.test' } }),
    env: baseEnv,
    next: () => { called = true; return new Response('ok'); }
  });
  assert.equal(response.status, 403);
  assert.equal(called, false);
});
