import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { prepareMigrations } from '../scripts/migration-plan.mjs';

mock.module('@workos-inc/node', { exports: { WorkOS: class { userManagement = { loadSealedSession: ({ sessionData }) => ({ authenticate: async () => ({ authenticated: ['alice', 'bob'].includes(sessionData), user: { id: sessionData, email: `${sessionData}@example.test`, emailVerified: true } }) }) }; } } });
const writer = await import('../functions/api/resume-writer.js');
const adminCodes = await import('../functions/api/admin/resume-writer-codes.js');
const sources = await import('../functions/api/resume-sources.js');
const reviews = await import('../functions/api/resume-records.js');
const { generateWriterCode, normalizeWriterCode } = await import('../functions/lib/writer-codes.js');
const { onRequest: middleware } = await import('../functions/api/_middleware.js');

const resumeText = [
  'Jordan Lee',
  'Rochester, NY | jordan.lee@example.test | (585) 555-0142',
  '',
  'EXPERIENCE',
  'Student Data Assistant, Monroe Community College, Rochester, NY, 2023 - 2025',
  '- Cleaned enrollment spreadsheets in Excel for 3 departments each week',
  '- Built weekly reports that advisors used to contact students',
  '',
  'EDUCATION',
  'Associate of Science, Computer Science, Monroe Community College, 2025',
  '',
  'SKILLS',
  'Excel, Python, customer service'
].join('\n');
const jobContext = 'Data Analyst\nCompany: Example Health\n\nUse SQL and Tableau to build reports for care teams.';
const analysis = {
  score: 68,
  summary: 'Solid reporting evidence. Quantify results and name the tools the job asks for.',
  profile: { currentTitle: 'Student Data Assistant', careerLevel: 'Early Career', skills: { technical: ['Python'], tools: ['Excel'], soft: [] }, workHistory: [], education: [] },
  jobDetails: { title: 'Data Analyst', company: 'Example Health' },
  jobQualifications: { requiredSkills: ['SQL', 'Excel'] },
  strengths: ['Weekly reporting for advisors'],
  improvements: [
    { title: 'Quantify your reporting work', detail: 'Say how many reports or students your work covered.', priority: 'High' },
    { title: 'Lead with data skills', detail: 'Move Skills above Education for an analyst role.', priority: 'Medium' }
  ],
  keywordAnalysis: { matched: ['Excel', 'Python'], missing: ['SQL', 'Tableau'] },
  sections: [{ name: 'Experience', score: 70, note: 'Relevant' }]
};
// What an honest rewrite of resumeText looks like: every fact comes from the resume.
const faithfulDraft = {
  name: 'Jordan Lee',
  headline: 'Data Analyst',
  contact: ['Rochester, NY', 'jordan.lee@example.test', '(585) 555-0142'],
  summary: 'Student data assistant who cleans enrollment data in Excel and builds weekly reports that advisors use to reach students.',
  sections: [
    { heading: 'Experience', entries: [{ title: 'Student Data Assistant', organization: 'Monroe Community College', location: 'Rochester, NY', dates: '2023 - 2025', bullets: ['Cleaned enrollment spreadsheets in Excel for 3 departments each week', 'Built weekly reports that advisors used to contact students'] }], lines: [] },
    { heading: 'Skills', entries: [], lines: ['Excel, Python, customer service'] },
    { heading: 'Education', entries: [{ title: 'Associate of Science, Computer Science', organization: 'Monroe Community College', location: '', dates: '2025', bullets: [] }], lines: [] }
  ],
  changes: ['Moved Skills above Education to lead with data skills.'],
  gaps: [{ item: 'SQL', question: 'The job asks for SQL. If you have used it, where?' }]
};

function setup(extraEnv = {}) {
  const sql = new DatabaseSync(':memory:');
  const directory = new URL('../migrations/', import.meta.url);
  const files = readdirSync(directory).filter((name) => name.endsWith('.sql')).sort().map((name) => ({ name, sql: readFileSync(new URL(name, directory), 'utf8') }));
  for (const migration of prepareMigrations(files, { application_captures: [], users: [] })) sql.exec(migration.sql);
  const statement = (query, values = []) => ({
    bind(...args) { return statement(query, args); },
    async run() { const result = sql.prepare(query).run(...values); return { success: true, meta: { changes: Number(result.changes) } }; },
    async first() { return sql.prepare(query).get(...values) || null; },
    async all() { return { results: sql.prepare(query).all(...values) }; }
  });
  const RESUME_FILES = { async put(key) { return { key }; }, async get() { return null; }, async delete() {} };
  return {
    sql,
    env: { DB: { prepare: statement }, RESUME_FILES, WORKOS_API_KEY: 'synthetic', WORKOS_CLIENT_ID: 'synthetic', WORKOS_COOKIE_PASSWORD: 'synthetic', APPLICATION_SYNC_SALT: 'synthetic', ADMIN_ACCESS_CODE: 'synthetic-admin', ARTIFICIAL_INTELLIGENCE_API_KEY: 'synthetic-key', ...extraEnv }
  };
}
function request(method, user, body, path) {
  return new Request(`https://example.test${path}`, { method, headers: { ...(user ? { Cookie: `wos-session=${user}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
function adminRequest(method, body, code = 'synthetic-admin') {
  return new Request('https://example.test/api/admin/resume-writer-codes', { method, headers: { ...(code ? { 'X-Admin-Access-Code': code } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
function snapshot(id) {
  const document = { schemaVersion: 'sagittaiq-resume-v1', text: resumeText, source: { format: 'pasted', fileName: '', mimeType: 'text/plain', size: new TextEncoder().encode(resumeText).length, sha256: '', extractor: 'synthetic', extractorVersion: '1', extractedAt: '2026-12-29T12:00:00Z', status: 'ready', warnings: [] }, pages: [], blocks: [{ id: 'block-1', page: null, text: resumeText, readingOrder: 0, geometry: null }] };
  return { requestId: id, consent: true, consentVersion: 'resume-source-v1', resumeDocument: document, resumeText, targetRole: 'Data Analyst', jobContext, position: { company: 'Example Health', title: 'Data Analyst', url: 'https://example.test/jobs/1' }, resumeLabel: 'Jordan resume' };
}
async function saveReport(env, user = 'alice') {
  const source = await sources.onRequestPost({ env, request: request('POST', user, snapshot(`snapshot-${user}`), '/api/resume-sources') });
  assert.ok([200, 201].includes(source.status), await source.clone().text());
  const { id: sourceId } = await source.json();
  const saved = await reviews.onRequestPost({ env, request: request('POST', user, { sourceId, consent: true, consentVersion: 'workforce-resume-profile-v1', analysis, resumeText, targetRole: 'Data Analyst', jobContext, retainRawResumeText: false }, '/api/resume-records') });
  assert.equal(saved.status, 200, await saved.clone().text());
  return (await saved.json()).id;
}
async function createCode(env, body = {}) {
  const response = await adminCodes.onRequestPost({ env, request: adminRequest('POST', body) });
  assert.equal(response.status, 201, await response.clone().text());
  return response.json();
}
function write(env, body, user = 'alice') {
  return writer.onRequestPost({ env, request: request('POST', user, body, '/api/resume-writer') });
}
// The OpenAI Responses API returns the text inside output[].content[], not as output_text.
function openAiResponse(value) {
  return Response.json({ id: 'resp_synthetic', object: 'response', status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify(value), annotations: [] }] }] });
}
function openAiReturns(value) {
  return mock.method(globalThis, 'fetch', async () => openAiResponse(value));
}
// The Claude Messages API returns the JSON as a text block in content[].
function claudeReturns(value, stopReason = 'end_turn') {
  return mock.method(globalThis, 'fetch', async () => Response.json({ id: 'msg_synthetic', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content: [{ type: 'text', text: JSON.stringify(value) }], stop_reason: stopReason, stop_sequence: null, usage: { input_tokens: 4200, output_tokens: 1300 } }));
}
// Workers AI in JSON mode returns the parsed object in response.
function workersAi(value) {
  const calls = [];
  return { calls, binding: { async run(model, input) { calls.push({ model, input }); return { response: value, usage: { prompt_tokens: 4200, completion_tokens: 1300 } }; } } };
}
const usesOf = (sql) => sql.prepare('SELECT uses FROM resume_writer_codes').get().uses;
const events = (sql) => sql.prepare('SELECT outcome, report_id AS reportId FROM resume_writer_events ORDER BY rowid').all().map((row) => ({ ...row }));

test('generated writer codes use an unambiguous alphabet and are unique', () => {
  const codes = Array.from({ length: 300 }, () => generateWriterCode());
  for (const code of codes) assert.match(code, /^SIQ-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);
  assert.equal(new Set(codes).size, codes.length);
});

test('codes are read the way people type them, and malformed codes are refused', () => {
  assert.equal(normalizeWriterCode(' siq abcd-efgh jkmn '), 'ABCDEFGHJKMN');
  assert.equal(normalizeWriterCode('abcdefghjkmn'), 'ABCDEFGHJKMN');
  for (const value of ['SIQ-ABCD-EFGH-JKM0', 'SIQ-ABCD-EFGH-JKM', 'SIQ-ABCD-EFGH-JKMNP', '', null, 42]) assert.equal(normalizeWriterCode(value), '', String(value));
});

test('admin endpoints need the admin code', async () => {
  const { sql, env } = setup();
  try {
    for (const code of ['', 'wrong']) {
      assert.equal((await adminCodes.onRequestGet({ env, request: adminRequest('GET', undefined, code) })).status, 401);
      assert.equal((await adminCodes.onRequestPost({ env, request: adminRequest('POST', {}, code) })).status, 401);
      assert.equal((await adminCodes.onRequestPatch({ env, request: adminRequest('PATCH', { id: 'x', action: 'revoke' }, code) })).status, 401);
    }
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM resume_writer_codes').get().n, 0);
  } finally { sql.close(); }
  const unconfigured = setup({ ADMIN_ACCESS_CODE: '' });
  try {
    assert.equal((await adminCodes.onRequestGet({ env: unconfigured.env, request: adminRequest('GET') })).status, 503);
  } finally { unconfigured.sql.close(); }
});

test('a new code is shown once; only its hash and a masked email are stored', async () => {
  const { sql, env } = setup();
  try {
    const { code, record } = await createCode(env, { email: 'Alice@Example.test ', uses: 2, expiresInDays: 10, note: 'Career fair' });
    assert.match(code, /^SIQ-/);
    assert.equal(record.codeHint, code.slice(-4));
    assert.equal(record.emailHint, 'al•••@example.test');
    assert.equal(record.attachedTo, 'email');
    assert.equal(record.maxUses, 2);
    assert.equal(record.uses, 0);
    assert.equal(record.status, 'active');
    assert.equal(record.note, 'Career fair');
    const days = (Date.parse(record.expiresAt) - Date.parse(record.createdAt)) / 86400000;
    assert.equal(Math.round(days), 10);
    const stored = JSON.stringify(sql.prepare('SELECT * FROM resume_writer_codes').all());
    assert.equal(stored.includes(code), false);
    assert.equal(stored.includes(normalizeWriterCode(code)), false);
    assert.equal(stored.toLowerCase().includes('alice@example.test'), false);
    const listed = await (await adminCodes.onRequestGet({ env, request: adminRequest('GET') })).json();
    assert.equal(listed.codes.length, 1);
    assert.equal(listed.codes[0].id, record.id);
    const shown = JSON.stringify(listed);
    assert.equal(shown.includes(code) || shown.includes(normalizeWriterCode(code)), false);
    for (const secret of ['code', 'codeHash', 'code_hash', 'emailHash', 'email_hash', 'email', 'userId', 'user_id']) assert.equal(secret in listed.codes[0], false, secret);
  } finally { sql.close(); }
});

test('code settings outside the allowed ranges are refused', async () => {
  const { sql, env } = setup();
  try {
    for (const body of [{ email: 'not-an-email' }, { uses: 0 }, { uses: 26 }, { uses: 1.5 }, { expiresInDays: 0 }, { expiresInDays: 366 }, { note: 'x'.repeat(121) }]) {
      const response = await adminCodes.onRequestPost({ env, request: adminRequest('POST', body) });
      assert.equal(response.status, 400, JSON.stringify(body));
    }
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM resume_writer_codes').get().n, 0);
    const defaults = await createCode(env);
    assert.equal(defaults.record.maxUses, 3);
    assert.equal(defaults.record.attachedTo, 'first-use');
    assert.equal(defaults.record.emailHint, '');
    assert.equal(Math.round((Date.parse(defaults.record.expiresAt) - Date.parse(defaults.record.createdAt)) / 86400000), 30);
  } finally { sql.close(); }
});

test('the writer needs a signed-in account', async () => {
  const { sql, env } = setup();
  try {
    for (const user of ['', 'mallory']) assert.equal((await write(env, { code: 'SIQ-AAAA-AAAA-AAAA', reportId: 'x' }, user)).status, 401);
  } finally { sql.close(); }
});

test('a valid code writes the resume from the saved review, logs the use and counts it', async () => {
  const { sql, env } = setup();
  const provider = openAiReturns(faithfulDraft);
  try {
    const reportId = await saveReport(env);
    const { code } = await createCode(env, { email: 'alice@example.test' });
    const response = await write(env, { code: code.toLowerCase().replaceAll('-', ' '), reportId });
    assert.equal(response.status, 200, await response.clone().text());
    const result = await response.json();
    assert.deepEqual(result.draft, faithfulDraft);
    assert.deepEqual(result.review, []);
    assert.equal(result.usesLeft, 2);
    assert.equal(result.usesAllowed, 3);
    assert.equal(usesOf(sql), 1);
    assert.deepEqual(events(sql), [{ outcome: 'written', reportId }]);

    assert.equal(provider.mock.callCount(), 1);
    const [url, init] = provider.mock.calls[0].arguments;
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(init.headers.Authorization, 'Bearer synthetic-key');
    const sent = JSON.parse(init.body);
    assert.equal(sent.model, 'gpt-5.4-mini');
    assert.equal(sent.text.format.type, 'json_schema');
    assert.equal(sent.text.format.strict, true);
    for (const expected of ['Cleaned enrollment spreadsheets in Excel for 3 departments each week', 'Quantify your reporting work', 'Say how many reports or students your work covered.', 'Tableau', 'Use SQL and Tableau to build reports for care teams.']) {
      assert.ok(sent.input.includes(expected), `prompt is missing: ${expected}`);
    }
  } finally { provider.mock.restore(); sql.close(); }
});

test('with a Claude key, the writer asks Claude for the resume as JSON', async () => {
  const { sql, env } = setup({ ANTHROPIC_API_KEY: 'synthetic-claude-key', AI: workersAi(faithfulDraft).binding });
  const provider = claudeReturns(faithfulDraft);
  try {
    const reportId = await saveReport(env);
    const { code } = await createCode(env, { email: 'alice@example.test' });
    const response = await write(env, { code, reportId });
    assert.equal(response.status, 200, await response.clone().text());
    assert.deepEqual((await response.json()).draft, faithfulDraft);
    assert.equal(provider.mock.callCount(), 1);
    const [url, init] = provider.mock.calls[0].arguments;
    assert.equal(url, 'https://api.anthropic.com/v1/messages');
    assert.equal(init.headers['x-api-key'], 'synthetic-claude-key');
    assert.equal(init.headers['anthropic-version'], '2023-06-01');
    const sent = JSON.parse(init.body);
    assert.equal(sent.model, 'claude-haiku-5-5');
    assert.equal(sent.output_config.format.type, 'json_schema');
    assert.deepEqual(sent.output_config.format.schema.required, ['name', 'headline', 'contact', 'summary', 'sections', 'changes', 'gaps']);
    assert.ok(sent.messages[0].content.includes('Cleaned enrollment spreadsheets in Excel for 3 departments each week'));
    assert.ok(sent.system.length > 0);
  } finally { provider.mock.restore(); sql.close(); }
});

test('WRITER_AI_MODEL picks the Claude model', async () => {
  const { sql, env } = setup({ ANTHROPIC_API_KEY: 'synthetic-claude-key', WRITER_AI_MODEL: 'claude-sonnet-5-5' });
  const provider = claudeReturns(faithfulDraft);
  try {
    const reportId = await saveReport(env);
    const { code } = await createCode(env, { email: 'alice@example.test' });
    assert.equal((await write(env, { code, reportId })).status, 200);
    assert.equal(JSON.parse(provider.mock.calls[0].arguments[1].body).model, 'claude-sonnet-5-5');
  } finally { provider.mock.restore(); sql.close(); }
});

test('a Claude reply cut off at its length limit is not used, and the use is given back', async () => {
  const { sql, env } = setup({ ANTHROPIC_API_KEY: 'synthetic-claude-key' });
  const provider = claudeReturns(faithfulDraft, 'max_tokens');
  try {
    const reportId = await saveReport(env);
    const { code } = await createCode(env, { email: 'alice@example.test' });
    assert.equal((await write(env, { code, reportId })).status, 502);
    assert.equal(usesOf(sql), 0);
  } finally { provider.mock.restore(); sql.close(); }
});

test('without a Claude key, the writer uses free Workers AI in JSON mode', async () => {
  const ai = workersAi(faithfulDraft);
  const { sql, env } = setup({ AI: ai.binding });
  const provider = mock.method(globalThis, 'fetch', async () => { throw new Error('the paid API must not be called'); });
  try {
    const reportId = await saveReport(env);
    const { code } = await createCode(env, { email: 'alice@example.test' });
    const response = await write(env, { code, reportId });
    assert.equal(response.status, 200, await response.clone().text());
    assert.deepEqual((await response.json()).draft, faithfulDraft);
    assert.equal(provider.mock.callCount(), 0);
    assert.equal(ai.calls.length, 1);
    assert.equal(ai.calls[0].model, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
    assert.equal(ai.calls[0].input.response_format.type, 'json_schema');
    assert.deepEqual(ai.calls[0].input.response_format.json_schema.required, ['name', 'headline', 'contact', 'summary', 'sections', 'changes', 'gaps']);
    assert.ok(ai.calls[0].input.messages.some((message) => message.content.includes('Cleaned enrollment spreadsheets in Excel for 3 departments each week')));
  } finally { provider.mock.restore(); sql.close(); }
});

test('WRITER_AI_PROVIDER overrides the automatic choice', async () => {
  const ai = workersAi(faithfulDraft);
  const { sql, env } = setup({ ANTHROPIC_API_KEY: 'synthetic-claude-key', AI: ai.binding, WRITER_AI_PROVIDER: 'openai' });
  const provider = openAiReturns(faithfulDraft);
  try {
    const reportId = await saveReport(env);
    const { code } = await createCode(env, { email: 'alice@example.test' });
    assert.equal((await write(env, { code, reportId })).status, 200);
    assert.equal(provider.mock.calls[0].arguments[0], 'https://api.openai.com/v1/responses');
    assert.equal(ai.calls.length, 0);
  } finally { provider.mock.restore(); sql.close(); }
});

test('details the original resume does not support are flagged for review', async () => {
  const { sql, env } = setup();
  const padded = structuredClone(faithfulDraft);
  padded.sections[0].entries[0].bullets[0] = 'Cleaned enrollment spreadsheets in Excel and SQL for 12 departments, cutting errors 40%';
  padded.sections[0].entries.push({ title: 'Data Analyst Intern', organization: 'Example Health', location: 'Rochester, NY', dates: '2025', bullets: ['Built dashboards for care teams'] });
  padded.sections[1].lines = ['Excel, Python, Tableau, customer service, Power BI'];
  const provider = openAiReturns(padded);
  try {
    const reportId = await saveReport(env);
    const { code } = await createCode(env, { email: 'alice@example.test' });
    const result = await (await write(env, { code, reportId })).json();
    const review = result.review.map(({ text, kind }) => `${kind}:${text}`).sort();
    assert.deepEqual(review, ['keyword:SQL', 'keyword:Tableau', 'number:12', 'number:40%', 'organization:Example Health', 'skill:Power BI', 'title:Data Analyst Intern'].sort());
  } finally { provider.mock.restore(); sql.close(); }
});

test('codes made for one email do not work for another account', async () => {
  const { sql, env } = setup();
  const provider = openAiReturns(faithfulDraft);
  try {
    const reportId = await saveReport(env, 'bob');
    const { code } = await createCode(env, { email: 'alice@example.test' });
    const response = await write(env, { code, reportId }, 'bob');
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'WRITER_CODE_OTHER_ACCOUNT');
    assert.equal(usesOf(sql), 0);
    assert.deepEqual(events(sql), [{ outcome: 'wrong_account', reportId: null }]);
    assert.equal(provider.mock.callCount(), 0);
  } finally { provider.mock.restore(); sql.close(); }
});

test('a code without an email belongs to the first account that uses it', async () => {
  const { sql, env } = setup();
  const provider = openAiReturns(faithfulDraft);
  try {
    const bobReport = await saveReport(env, 'bob');
    const aliceReport = await saveReport(env, 'alice');
    const { code } = await createCode(env);
    assert.equal((await write(env, { code, reportId: bobReport }, 'bob')).status, 200);
    const listed = await (await adminCodes.onRequestGet({ env, request: adminRequest('GET') })).json();
    assert.equal(listed.codes[0].claimed, true);
    const other = await write(env, { code, reportId: aliceReport }, 'alice');
    assert.equal(other.status, 403);
    assert.equal((await other.json()).code, 'WRITER_CODE_OTHER_ACCOUNT');
    assert.equal(usesOf(sql), 1);
  } finally { provider.mock.restore(); sql.close(); }
});

test('revoked, expired and used-up codes are refused and logged without calling the writer', async () => {
  const { sql, env } = setup();
  const provider = openAiReturns(faithfulDraft);
  try {
    const reportId = await saveReport(env);
    const revoked = await createCode(env, { email: 'alice@example.test' });
    const patched = await adminCodes.onRequestPatch({ env, request: adminRequest('PATCH', { id: revoked.record.id, action: 'revoke' }) });
    assert.equal((await patched.json()).record.status, 'revoked');
    const expired = await createCode(env, { email: 'alice@example.test' });
    sql.prepare('UPDATE resume_writer_codes SET expires_at = ? WHERE id = ?').run('2020-01-01T00:00:00.000Z', expired.record.id);
    const single = await createCode(env, { email: 'alice@example.test', uses: 1 });
    assert.equal((await write(env, { code: single.code, reportId })).status, 200);
    for (const [code, expected] of [[revoked.code, 'WRITER_CODE_REVOKED'], [expired.code, 'WRITER_CODE_EXPIRED'], [single.code, 'WRITER_CODE_USED_UP']]) {
      const response = await write(env, { code, reportId });
      assert.equal(response.status, 403);
      assert.equal((await response.json()).code, expected);
    }
    assert.equal(provider.mock.callCount(), 1);
    assert.deepEqual(events(sql).map((event) => event.outcome), ['written', 'revoked', 'expired', 'used_up']);
    assert.equal((await adminCodes.onRequestPatch({ env, request: adminRequest('PATCH', { id: 'missing', action: 'revoke' }) })).status, 404);
  } finally { provider.mock.restore(); sql.close(); }
});

test('two requests racing for the last use only write once', async () => {
  const { sql, env } = setup();
  const provider = openAiReturns(faithfulDraft);
  try {
    const reportId = await saveReport(env);
    const { code } = await createCode(env, { email: 'alice@example.test', uses: 1 });
    const statuses = (await Promise.all([write(env, { code, reportId }), write(env, { code, reportId })])).map((response) => response.status).sort();
    assert.deepEqual(statuses, [200, 403]);
    assert.equal(provider.mock.callCount(), 1);
    assert.equal(usesOf(sql), 1);
  } finally { provider.mock.restore(); sql.close(); }
});

test('a failed or empty rewrite gives the use back', async () => {
  const { sql, env } = setup();
  try {
    const reportId = await saveReport(env);
    const { code } = await createCode(env, { email: 'alice@example.test' });
    const outage = mock.method(globalThis, 'fetch', async () => { throw new Error('synthetic provider outage'); });
    const failed = await write(env, { code, reportId });
    outage.mock.restore();
    assert.equal(failed.status, 502);
    const empty = openAiReturns({ ...faithfulDraft, sections: [{ heading: 'Experience', entries: [{ title: ' ', organization: '', location: '', dates: '', bullets: ['  '] }], lines: [' '] }] });
    const unusable = await write(env, { code, reportId });
    empty.mock.restore();
    assert.equal(unusable.status, 502);
    assert.equal(usesOf(sql), 0);
    assert.deepEqual(events(sql).map((event) => event.outcome), ['failed', 'failed']);
  } finally { sql.close(); }
});

test('a report that is not yours, or no AI provider, costs no use', async () => {
  const { sql, env } = setup();
  const provider = openAiReturns(faithfulDraft);
  try {
    const aliceReport = await saveReport(env, 'alice');
    const { code } = await createCode(env, { email: 'bob@example.test' });
    const response = await write(env, { code, reportId: aliceReport }, 'bob');
    assert.equal(response.status, 404);
    const bobReport = await saveReport(env, 'bob');
    const offline = { ...env, ARTIFICIAL_INTELLIGENCE_API_KEY: '' };
    assert.equal((await writer.onRequestPost({ env: offline, request: request('POST', 'bob', { code, reportId: bobReport }, '/api/resume-writer') })).status, 503);
    assert.equal(usesOf(sql), 0);
    assert.equal(provider.mock.callCount(), 0);
  } finally { provider.mock.restore(); sql.close(); }
});

test('too many wrong codes pause attempts for the day', async () => {
  const { sql, env } = setup();
  const provider = openAiReturns(faithfulDraft);
  try {
    const reportId = await saveReport(env);
    const { code } = await createCode(env, { email: 'alice@example.test' });
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await write(env, { code: 'SIQ-AAAA-AAAA-AAAA', reportId });
      assert.equal(response.status, 403);
      assert.equal((await response.json()).code, 'WRITER_CODE_INVALID');
    }
    const paused = await write(env, { code, reportId });
    assert.equal(paused.status, 429);
    assert.equal((await paused.json()).code, 'WRITER_RATE_LIMITED');
    assert.equal(usesOf(sql), 0);
    assert.equal(provider.mock.callCount(), 0);
  } finally { provider.mock.restore(); sql.close(); }
});

test('the admin list shows each code\'s recent activity, newest first', async () => {
  const { sql, env } = setup();
  const provider = openAiReturns(faithfulDraft);
  try {
    const reportId = await saveReport(env);
    const { code } = await createCode(env, { email: 'alice@example.test' });
    await write(env, { code, reportId });
    const listed = await (await adminCodes.onRequestGet({ env, request: adminRequest('GET') })).json();
    assert.equal(listed.codes[0].uses, 1);
    assert.ok(listed.codes[0].lastUsedAt);
    assert.deepEqual(listed.codes[0].events.map((event) => event.outcome), ['written']);
  } finally { provider.mock.restore(); sql.close(); }
});

test('before the database update, both endpoints explain that the writer is not set up', async () => {
  const { sql, env } = setup();
  try {
    sql.exec('DROP TABLE resume_writer_events; DROP TABLE resume_writer_codes;');
    assert.equal((await adminCodes.onRequestGet({ env, request: adminRequest('GET') })).status, 503);
    assert.equal((await write(env, { code: 'SIQ-AAAA-AAAA-AAAA', reportId: 'x' })).status, 503);
  } finally { sql.close(); }
});

test('cross-site requests cannot use the writer or create codes', async () => {
  for (const path of ['resume-writer', 'admin/resume-writer-codes']) {
    let reached = false;
    const response = await middleware({ request: new Request(`https://sagittaiq.com/api/${path}`, { method: 'POST', headers: { Origin: 'https://evil.test' } }), next: () => { reached = true; return new Response('ok'); } });
    assert.equal(response.status, 403, path);
    assert.equal(reached, false);
  }
});

const sqlAnswer = { item: 'SQL', question: 'The job asks for SQL. If you have used it, where?', answer: 'Used SQL in my database class to query enrollment tables' };
const promptOf = (provider, call) => JSON.parse(provider.mock.calls[call].arguments[1].body).input;

test('answers given with the first write reach the writer and count as facts in the check', async () => {
  const { sql, env } = setup();
  const withAnswer = structuredClone(faithfulDraft);
  withAnswer.sections[0].entries[0].bullets.push('Used SQL in a database class to query enrollment tables');
  const provider = openAiReturns(withAnswer);
  try {
    const reportId = await saveReport(env);
    const { code } = await createCode(env, { email: 'alice@example.test' });
    const response = await write(env, { code, reportId, answers: [
      sqlAnswer,
      { item: 'Tableau', question: 'The job asks for Tableau. Have you used it?', answer: 'No.' },
      { item: 'Report count', question: 'How many reports did you build?', answer: '   ' }
    ] });
    assert.equal(response.status, 200, await response.clone().text());
    assert.deepEqual((await response.json()).review, []);
    const prompt = promptOf(provider, 0);
    assert.ok(prompt.includes('Used SQL in my database class to query enrollment tables'));
    assert.equal(prompt.includes('The job asks for Tableau. Have you used it?'), false);
    assert.equal(prompt.includes('How many reports did you build?'), false);
  } finally { provider.mock.restore(); sql.close(); }
});

test("answering the writer's questions updates the draft without using the code again", async () => {
  const { sql, env } = setup();
  const updated = structuredClone(faithfulDraft);
  updated.gaps = [];
  updated.sections[1].lines = ['Excel, Python, SQL, customer service'];
  const replies = [faithfulDraft, updated];
  const provider = mock.method(globalThis, 'fetch', async () => openAiResponse(replies.shift()));
  try {
    const reportId = await saveReport(env);
    const { code } = await createCode(env, { email: 'alice@example.test', uses: 1 });
    const first = await (await write(env, { code, reportId })).json();
    assert.ok(first.draftId);
    assert.equal(first.revisionsLeft, 3);
    const response = await write(env, { reportId, draftId: first.draftId, answers: [sqlAnswer] });
    assert.equal(response.status, 200, await response.clone().text());
    const second = await response.json();
    assert.deepEqual(second.draft, updated);
    assert.deepEqual(second.review, []);
    assert.equal(second.draftId, first.draftId);
    assert.equal(second.revisionsLeft, 2);
    assert.equal(second.usesLeft, 0);
    assert.equal(usesOf(sql), 1);
    assert.ok(promptOf(provider, 1).includes('Used SQL in my database class to query enrollment tables'));
    const logged = sql.prepare('SELECT outcome, parent_id AS parentId FROM resume_writer_events ORDER BY rowid').all().map((row) => ({ ...row }));
    assert.deepEqual(logged, [{ outcome: 'written', parentId: null }, { outcome: 'revised', parentId: first.draftId }]);
  } finally { provider.mock.restore(); sql.close(); }
});

test('a draft can be updated three times, only by its owner, within a day', async () => {
  const { sql, env } = setup();
  const provider = openAiReturns(faithfulDraft);
  try {
    const reportId = await saveReport(env);
    const { code } = await createCode(env, { email: 'alice@example.test' });
    const { draftId } = await (await write(env, { code, reportId })).json();
    for (let update = 0; update < 3; update += 1) assert.equal((await write(env, { reportId, draftId, answers: [sqlAnswer] })).status, 200);
    const fourth = await write(env, { reportId, draftId, answers: [sqlAnswer] });
    assert.equal(fourth.status, 429);
    assert.equal((await fourth.json()).code, 'WRITER_UPDATES_USED');

    const bobReport = await saveReport(env, 'bob');
    const stranger = await write(env, { reportId: bobReport, draftId, answers: [sqlAnswer] }, 'bob');
    assert.equal(stranger.status, 404);
    assert.equal((await stranger.json()).code, 'WRITER_DRAFT_NOT_FOUND');

    const { draftId: older } = await (await write(env, { code, reportId })).json();
    sql.prepare('UPDATE resume_writer_events SET created_at = ? WHERE id = ?').run('2020-01-01T00:00:00.000Z', older);
    const stale = await write(env, { reportId, draftId: older, answers: [sqlAnswer] });
    assert.equal(stale.status, 410);
    assert.equal((await stale.json()).code, 'WRITER_DRAFT_EXPIRED');
    assert.equal(provider.mock.callCount(), 5);
  } finally { provider.mock.restore(); sql.close(); }
});

test('an update needs at least one real answer', async () => {
  const { sql, env } = setup();
  const provider = openAiReturns(faithfulDraft);
  try {
    const reportId = await saveReport(env);
    const { code } = await createCode(env, { email: 'alice@example.test' });
    const { draftId } = await (await write(env, { code, reportId })).json();
    for (const answers of [undefined, [], [{ ...sqlAnswer, answer: '  ' }], [{ ...sqlAnswer, answer: 'no' }]]) {
      const response = await write(env, { reportId, draftId, answers });
      assert.equal(response.status, 400, JSON.stringify(answers));
      assert.equal((await response.json()).code, 'WRITER_ANSWERS_MISSING');
    }
    assert.equal(provider.mock.callCount(), 1);
  } finally { provider.mock.restore(); sql.close(); }
});

test('a turned-off code stops updates to its drafts', async () => {
  const { sql, env } = setup();
  const provider = openAiReturns(faithfulDraft);
  try {
    const reportId = await saveReport(env);
    const { code, record } = await createCode(env, { email: 'alice@example.test' });
    const { draftId } = await (await write(env, { code, reportId })).json();
    await adminCodes.onRequestPatch({ env, request: adminRequest('PATCH', { id: record.id, action: 'revoke' }) });
    const response = await write(env, { reportId, draftId, answers: [sqlAnswer] });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'WRITER_CODE_REVOKED');
    assert.equal(provider.mock.callCount(), 1);
  } finally { provider.mock.restore(); sql.close(); }
});

test('a failed update is logged and does not count against the draft', async () => {
  const { sql, env } = setup();
  let failNext = false;
  const provider = mock.method(globalThis, 'fetch', async () => {
    if (failNext) { failNext = false; throw new Error('synthetic provider outage'); }
    return openAiResponse(faithfulDraft);
  });
  try {
    const reportId = await saveReport(env);
    const { code } = await createCode(env, { email: 'alice@example.test' });
    const { draftId } = await (await write(env, { code, reportId })).json();
    failNext = true;
    assert.equal((await write(env, { reportId, draftId, answers: [sqlAnswer] })).status, 502);
    const retried = await (await write(env, { reportId, draftId, answers: [sqlAnswer] })).json();
    assert.equal(retried.revisionsLeft, 2);
    assert.equal(usesOf(sql), 1);
    const logged = sql.prepare('SELECT outcome, parent_id AS parentId FROM resume_writer_events ORDER BY rowid').all().map((row) => row.outcome);
    assert.deepEqual(logged, ['written', 'failed', 'revised']);
  } finally { provider.mock.restore(); sql.close(); }
});
