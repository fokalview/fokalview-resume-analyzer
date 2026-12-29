import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { prepareMigrations } from '../scripts/migration-plan.mjs';

// WorkOS and Resend are replaced; the invite route, waitlist route and SQL run unchanged.
const workos = { users: [], invitations: [], sent: [] };
mock.module('@workos-inc/node', { exports: { WorkOS: class {
  userManagement = {
    async listUsers() { return { data: workos.users }; },
    async listInvitations() { return { data: workos.invitations }; },
    async sendInvitation({ email }) {
      const invitation = { id: `inv_${workos.sent.length + 1}`, state: 'pending', email, acceptInvitationUrl: `https://auth.example.test/invite?invitation_token=tok${workos.sent.length + 1}`, expiresAt: '2026-12-22T00:00:00.000Z' };
      workos.sent.push(invitation);
      workos.invitations.push(invitation);
      return invitation;
    }
  };
}}});

const { onRequestPost: invite } = await import('../functions/api/admin/invite.js');
const { onRequestPost: signup } = await import('../functions/api/waitlist.js');

let emails = [];
let resendStatus = 200;
globalThis.fetch = async (url, init) => {
  assert.equal(url, 'https://api.resend.com/emails');
  emails.push({ headers: init.headers, body: JSON.parse(init.body) });
  return resendStatus === 200 ? Response.json({ id: `email_${emails.length}` }) : new Response('provider error', { status: resendStatus });
};

beforeEach(() => { workos.users = []; workos.invitations = []; workos.sent = []; emails = []; resendStatus = 200; });

function setup(extraEnv = {}) {
  const sql = new DatabaseSync(':memory:');
  const files = readdirSync(new URL('../migrations/', import.meta.url)).filter((name) => name.endsWith('.sql')).sort()
    .map((name) => ({ name, sql: readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8') }));
  for (const file of prepareMigrations(files, { application_captures: [], users: [] })) sql.exec(file.sql);
  const statement = (query, args = []) => ({
    bind: (...values) => statement(query, values),
    async run() { return sql.prepare(query).run(...args); },
    async first() { return sql.prepare(query).get(...args) || null; },
    async all() { return { results: sql.prepare(query).all(...args) }; }
  });
  const env = {
    DB: { prepare: statement }, ADMIN_ACCESS_CODE: 'admin-test', APPLICATION_SYNC_SALT: 'test-only',
    WORKOS_API_KEY: 'test', WORKOS_CLIENT_ID: 'client_test', WORKOS_COOKIE_PASSWORD: 'test-password',
    RESEND_API_KEY: 're_test', EMAIL_FROM: 'SagittaIQ <hello@sagittaiq.com>', EMAIL_REPLY_TO: 'owner@example.test',
    APP_ORIGIN: 'https://sagittaiq.com', ...extraEnv
  };
  return { sql, env };
}
const adminPost = (body, code = 'admin-test') => new Request('https://sagittaiq.com/api/admin/invite', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(code ? { 'X-Admin-Access-Code': code } : {}) }, body: JSON.stringify(body)
});
const exampleSignup = {
  name: 'Jordan Rivera', email: 'Jordan@Example.test', phone: '', userType: 'Individual Job Seeker',
  preferredContactMethod: 'Email', country: 'United States', state: 'New York', city: 'Rochester',
  targetRole: 'Data Analyst', betaInterest: true
};
async function joinWaitlist(env, body = exampleSignup) {
  const response = await signup({ request: new Request('https://sagittaiq.com/api/waitlist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env });
  assert.equal(response.status, 200, await response.clone().text());
  return (await response.json()).id;
}
const latestPlan = (sql, leadId) => sql.prepare('SELECT status, notes FROM waitlist_outreach WHERE lead_id = ? ORDER BY revision DESC LIMIT 1').get(leadId);

test('joining the waitlist emails a thank-you and, when set, a notice to the owner', async () => {
  const { sql, env } = setup({ OWNER_NOTIFY_EMAIL: 'owner@example.test' });
  try {
    const id = await joinWaitlist(env);
    assert.equal(emails.length, 2);
    const thanks = emails.find((email) => email.body.to[0] === 'jordan@example.test');
    assert.equal(thanks.body.subject, "You're on the SagittaIQ waitlist");
    assert.equal(thanks.body.from, 'SagittaIQ <hello@sagittaiq.com>');
    assert.equal(thanks.body.reply_to, 'owner@example.test');
    assert.match(thanks.body.text, /^Hi Jordan,/);
    assert.equal(thanks.headers['Idempotency-Key'], `waitlist-thanks/${id}`);
    const notice = emails.find((email) => email.body.to[0] === 'owner@example.test');
    assert.match(notice.body.subject, /New waitlist signup: Jordan Rivera/);
    assert.match(notice.body.text, /https:\/\/sagittaiq\.com\/admin/);
  } finally { sql.close(); }
});

test('the signup notice goes to every address listed in OWNER_NOTIFY_EMAIL', async () => {
  const { sql, env } = setup({ OWNER_NOTIFY_EMAIL: ' owner@example.test, Second@Example.org;OWNER@example.test ,' });
  try {
    await joinWaitlist(env);
    assert.equal(emails.length, 2);
    const notice = emails.find((email) => /New waitlist signup/.test(email.body.subject));
    assert.deepEqual(notice.body.to, ['owner@example.test', 'Second@Example.org']);
  } finally { sql.close(); }
});

test('a failed or unconfigured email never blocks the waitlist signup', async () => {
  const failing = setup();
  try { resendStatus = 500; await joinWaitlist(failing.env); assert.equal(emails.length, 1); } finally { failing.sql.close(); }
  const unconfigured = setup({ RESEND_API_KEY: '' });
  try { emails = []; await joinWaitlist(unconfigured.env); assert.equal(emails.length, 0); } finally { unconfigured.sql.close(); }
});

test('people\'s names are escaped in email HTML', async () => {
  const { sql, env } = setup();
  try {
    await joinWaitlist(env, { ...exampleSignup, name: '<img src=x onerror=alert(1)> Rivera' });
    assert.doesNotMatch(emails[0].body.html, /<img src=x/);
    assert.match(emails[0].body.html, /&lt;img/);
  } finally { sql.close(); }
});

test('inviting refuses requests without the admin code before contacting WorkOS', async () => {
  const { sql, env } = setup();
  try {
    const response = await invite({ request: adminPost({ leadId: 'x' }, ''), env });
    assert.equal(response.status, 401);
    assert.equal(workos.sent.length, 0);
  } finally { sql.close(); }
});

test('inviting a waitlist contact creates the invitation, emails the welcome link and notes it in their plan', async () => {
  const { sql, env } = setup();
  try {
    const leadId = await joinWaitlist(env);
    emails = [];
    const response = await invite({ request: adminPost({ leadId }), env });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.status, 'invitation_sent');
    assert.equal(result.welcomeEmail.status, 'sent');
    assert.equal(workos.sent[0].email, 'jordan@example.test');
    assert.equal(emails.length, 1);
    assert.equal(emails[0].body.subject, "You're in: welcome to SagittaIQ");
    assert.match(emails[0].body.text, /Create your account: https:\/\/auth\.example\.test\/invite\?invitation_token=tok1/);
    assert.match(emails[0].body.html, /href="https:\/\/auth\.example\.test\/invite\?invitation_token=tok1"/);
    assert.match(emails[0].headers['Idempotency-Key'], /^welcome-invite\/inv_1\/\d+$/);
    const plan = latestPlan(sql, leadId);
    assert.equal(plan.status, 'Contacted');
    assert.match(plan.notes, /^Invited to SagittaIQ on \d{4}-\d{2}-\d{2}\.$/);

    // Inviting again reuses the pending invitation and resends the same link without a duplicate note.
    emails = [];
    const again = await (await invite({ request: adminPost({ leadId }), env })).json();
    assert.equal(again.status, 'invitation_pending');
    assert.equal(workos.sent.length, 1);
    assert.match(emails[0].body.text, /invitation_token=tok1/);
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM waitlist_outreach WHERE lead_id = ?').get(leadId).n, 1);
  } finally { sql.close(); }
});

test('people who already have an account are not emailed or re-marked', async () => {
  const { sql, env } = setup();
  try {
    const leadId = await joinWaitlist(env);
    emails = [];
    workos.users = [{ id: 'user_existing', email: 'jordan@example.test' }];
    const result = await (await invite({ request: adminPost({ leadId }), env })).json();
    assert.equal(result.status, 'account_exists');
    assert.equal(emails.length, 0);
    assert.equal(latestPlan(sql, leadId), undefined);
  } finally { sql.close(); }
});

test('if the welcome email fails, the admin still gets the link to send by hand', async () => {
  const { sql, env } = setup();
  try {
    const leadId = await joinWaitlist(env);
    resendStatus = 422;
    const result = await (await invite({ request: adminPost({ leadId }), env })).json();
    assert.equal(result.welcomeEmail.status, 'failed');
    assert.equal(result.acceptInvitationUrl, 'https://auth.example.test/invite?invitation_token=tok1');
  } finally { sql.close(); }
});
