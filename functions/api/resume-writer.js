import { ensureUser } from "./identity.js";
import { tableColumns } from "./ids.js";
import { verifiedSession } from "../lib/workos.js";
import { hashWriterCode, hashWriterEmail, normalizeWriterCode } from "../lib/writer-codes.js";
import { changedRows, codeStatus, json, logWriterEvent, writerTablesReady } from "../lib/writer-store.js";
import { WRITER_LEVELS, cleanAnswers, reviewDraft, sourceWithAnswers, writeResumeDraft, writerAiConfig, writerAiReady } from "../lib/resume-writer.js";

// Writes an updated resume from one of the signed-in person's saved reviews.
//
// Write:  { code, reportId, answers? }  Needs a writer code. The code's level picks the AI
//         (Writer AI, Pro or Premium). A use is counted only when a draft is written;
//         failures give it back. Returns a draftId.
// Update: { reportId, draftId, answers } Rewrites that draft with the person's answers to
//         missing-information questions. No code use; up to 3 updates within a day.
//
// Every attempt is logged in resume_writer_events. Resume text, answers and drafts are not stored.

const FAILED_ATTEMPT_LIMIT = 10;
const UPDATE_LIMIT = 3;
const DAY = 86400000;

const REFUSALS = {
  revoked: ["WRITER_CODE_REVOKED", "This code was turned off. Ask for a new one."],
  expired: ["WRITER_CODE_EXPIRED", "This code has expired. Ask for a new one."],
  used_up: ["WRITER_CODE_USED_UP", "This code has no uses left. Ask for a new one."]
};

export async function onRequestPost({ request, env }) {
  const identity = await ensureUser(request, env);
  if (!identity) return json({ error: "Sign in with a verified account." }, 401);
  if (!(await writerTablesReady(env.DB))) {
    return json({ error: "The resume writer isn't available yet.", code: "WRITER_NOT_READY" }, 503);
  }

  const body = await request.json().catch(() => null);
  const reportId = typeof body?.reportId === "string" ? body.reportId.trim() : "";
  const draftId = typeof body?.draftId === "string" ? body.draftId.trim() : "";
  const answers = cleanAnswers(body?.answers);
  if (!reportId || reportId.length > 120 || draftId.length > 120) {
    return json({ error: "Open one of your saved reviews, then try again.", code: "WRITER_REQUEST_INVALID" }, 400);
  }
  if (draftId) return update(env, identity.userId, reportId, draftId, answers);
  return write(request, env, identity.userId, reportId, body?.code, answers);
}

export async function onRequestOptions() {
  return new Response(null, { status: 204 });
}

async function write(request, env, userId, reportId, typedCode, answers) {
  const typed = typeof typedCode === "string" ? typedCode.trim() : "";
  if (!typed || typed.length > 64) {
    return json({ error: "Enter your writer code and open one of your saved reviews.", code: "WRITER_REQUEST_INVALID" }, 400);
  }

  const since = new Date(Date.now() - DAY).toISOString();
  const failures = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM resume_writer_events WHERE user_id = ? AND outcome IN ('not_found', 'wrong_account') AND created_at > ?"
  ).bind(userId, since).first();
  if (Number(failures?.n || 0) >= FAILED_ATTEMPT_LIMIT) {
    await logWriterEvent(env.DB, { userId, outcome: "rate_limited" });
    return json({ error: "Too many codes didn't work today. Try again tomorrow, or ask for a new code.", code: "WRITER_RATE_LIMITED" }, 429);
  }

  const normalized = normalizeWriterCode(typed);
  const code = normalized
    ? await env.DB.prepare("SELECT * FROM resume_writer_codes WHERE code_hash = ?").bind(await hashWriterCode(normalized)).first()
    : null;
  if (!code) {
    await logWriterEvent(env.DB, { userId, outcome: "not_found" });
    return json({ error: "That code doesn't work. Check it and try again.", code: "WRITER_CODE_INVALID" }, 403);
  }
  if (!(await belongsToAccount(code, request, env, userId))) {
    await logWriterEvent(env.DB, { codeId: code.id, userId, outcome: "wrong_account" });
    return json({ error: "This code was made for a different account. Sign in with the email the code was sent to.", code: "WRITER_CODE_OTHER_ACCOUNT" }, 403);
  }
  const status = codeStatus(code);
  if (status !== "active") return refuse(env, code.id, userId, status);

  const report = await loadReport(env, userId, reportId);
  const missing = missingReportResponse(report);
  if (missing) return missing;
  const config = writerAiConfig(env, code.tier);
  if (!writerAiReady(config)) return unavailable(code.tier);

  // Count the use before writing, in one conditional update, so two requests can never
  // both take the last use. A code with no email is claimed by its first account here.
  const now = new Date().toISOString();
  const reserved = await env.DB.prepare(
    `UPDATE resume_writer_codes
     SET uses = uses + 1, last_used_at = ?, user_id = COALESCE(user_id, ?)
     WHERE id = ? AND revoked_at IS NULL AND uses < max_uses AND (expires_at IS NULL OR expires_at > ?)
       AND (email_hash IS NOT NULL OR user_id IS NULL OR user_id = ?)`
  ).bind(now, userId, code.id, now, userId).run();
  if (!changedRows(reserved)) return refuse(env, code.id, userId, "used_up");

  let draft;
  try {
    draft = await writeResumeDraft({ ...report, answers }, config);
  } catch {
    await env.DB.prepare("UPDATE resume_writer_codes SET uses = uses - 1 WHERE id = ? AND uses > 0").bind(code.id).run();
    await logWriterEvent(env.DB, { codeId: code.id, userId, reportId, outcome: "failed" });
    return json({ error: "The writer couldn't finish this time. Your code wasn't used, so you can try again.", code: "WRITER_FAILED" }, 502);
  }
  const draftId = await logWriterEvent(env.DB, { codeId: code.id, userId, reportId, outcome: "written" });
  return finish(env, code.id, { draft, report, answers, draftId, tier: code.tier, updatesLeft: UPDATE_LIMIT });
}

async function update(env, userId, reportId, draftId, answers) {
  if (!answers.length) return json({ error: "Answer at least one question, then try again.", code: "WRITER_ANSWERS_MISSING" }, 400);
  const parent = await env.DB.prepare(
    `SELECT e.id, e.code_id AS codeId, e.created_at AS createdAt, c.tier, c.revoked_at, c.expires_at, c.uses, c.max_uses
     FROM resume_writer_events e JOIN resume_writer_codes c ON c.id = e.code_id
     WHERE e.id = ? AND e.user_id = ? AND e.report_id = ? AND e.outcome = 'written'`
  ).bind(draftId, userId, reportId).first();
  if (!parent) return json({ error: "This draft wasn't found. Write a new version.", code: "WRITER_DRAFT_NOT_FOUND" }, 404);
  if (Date.parse(parent.createdAt) <= Date.now() - DAY) {
    return json({ error: "This draft is more than a day old. Write a new version to keep updating it.", code: "WRITER_DRAFT_EXPIRED" }, 410);
  }
  // A used-up code can still finish the drafts it made; a turned-off or expired one can't.
  const status = codeStatus(parent);
  if (status === "revoked" || status === "expired") return refuse(env, parent.codeId, userId, status, draftId);

  const report = await loadReport(env, userId, reportId);
  const missing = missingReportResponse(report);
  if (missing) return missing;
  const config = writerAiConfig(env, parent.tier);
  if (!writerAiReady(config)) return unavailable(parent.tier);

  // Reserve the update in one statement so parallel requests can't go past the limit.
  const updateId = `wevt_${crypto.randomUUID()}`;
  const reserved = await env.DB.prepare(
    `INSERT INTO resume_writer_events (id, code_id, user_id, report_id, parent_id, outcome, created_at)
     SELECT ?, ?, ?, ?, ?, 'revised', ?
     WHERE (SELECT COUNT(*) FROM resume_writer_events WHERE parent_id = ? AND outcome = 'revised') < ?`
  ).bind(updateId, parent.codeId, userId, reportId, draftId, new Date().toISOString(), draftId, UPDATE_LIMIT).run();
  if (!changedRows(reserved)) {
    return json({ error: `This draft has been updated ${UPDATE_LIMIT} times. Write a new version to keep going.`, code: "WRITER_UPDATES_USED" }, 429);
  }

  let draft;
  try {
    draft = await writeResumeDraft({ ...report, answers }, config);
  } catch {
    await env.DB.prepare("UPDATE resume_writer_events SET outcome = 'failed' WHERE id = ?").bind(updateId).run();
    return json({ error: "The update didn't finish. Nothing was used, so you can try again.", code: "WRITER_FAILED" }, 502);
  }
  const done = await env.DB.prepare("SELECT COUNT(*) AS n FROM resume_writer_events WHERE parent_id = ? AND outcome = 'revised'").bind(draftId).first();
  return finish(env, parent.codeId, { draft, report, answers, draftId, tier: parent.tier, updatesLeft: Math.max(0, UPDATE_LIMIT - Number(done?.n || 0)) });
}

async function finish(env, codeId, { draft, report, answers, draftId, tier, updatesLeft }) {
  const review = reviewDraft(draft, sourceWithAnswers(report.resumeText, answers), { missingKeywords: report.analysis?.keywordAnalysis?.missing });
  const code = await env.DB.prepare("SELECT uses, max_uses, expires_at FROM resume_writer_codes WHERE id = ?").bind(codeId).first();
  return json({
    draft,
    review,
    draftId,
    tier,
    revisionsLeft: updatesLeft,
    usesLeft: Math.max(0, Number(code.max_uses) - Number(code.uses)),
    usesAllowed: Number(code.max_uses),
    expiresAt: code.expires_at || null
  });
}

async function refuse(env, codeId, userId, status, parentId = null) {
  await logWriterEvent(env.DB, { codeId, userId, parentId, outcome: status });
  const [reason, message] = REFUSALS[status];
  return json({ error: message, code: reason }, 403);
}

function missingReportResponse(report) {
  if (!report) return json({ error: "Open one of your saved reviews, then try again.", code: "WRITER_REPORT_NOT_FOUND" }, 404);
  if (!report.resumeText.trim()) {
    return json({ error: "This review has no saved copy of your resume text. Run a new review, then try again.", code: "WRITER_RESUME_TEXT_MISSING" }, 409);
  }
  return null;
}

// Writer AI needs the Workers AI binding; Pro and Premium need the Claude key.
function unavailable(tier) {
  if (tier === "pro" || tier === "premium") {
    return json({ error: `${WRITER_LEVELS[tier].label} writing isn't available right now. Your code wasn't used.`, code: "WRITER_LEVEL_UNAVAILABLE" }, 503);
  }
  return json({ error: "The writer is offline right now. Your code wasn't used.", code: "WRITER_UNAVAILABLE" }, 503);
}

// A code made for an email works for whoever signs in with that verified email.
// A code made without one works for the first account that uses it, and then only that one.
async function belongsToAccount(code, request, env, userId) {
  if (!code.email_hash) return !code.user_id || code.user_id === userId;
  const session = await verifiedSession(request, env).catch(() => null);
  if (!session?.authenticated || !session.user?.emailVerified || !session.user.email) return false;
  return code.email_hash === (await hashWriterEmail(session.user.email));
}

async function loadReport(env, userId, reportId) {
  const columns = await tableColumns(env.DB, "resume_records");
  const linked = columns.has("source_id");
  const row = await env.DB.prepare(
    `SELECT r.analysis_json AS analysisJson, r.target_role AS targetRole, r.job_context AS jobContext,
            r.raw_resume_text AS rawResumeText, ${linked ? "s.resume_text" : "NULL"} AS sourceText
     FROM resume_records r
     ${linked ? "LEFT JOIN resume_sources s ON s.id = r.source_id AND s.user_id = r.user_id" : ""}
     WHERE r.id = ? AND r.user_id = ?`
  ).bind(reportId, userId).first();
  if (!row) return null;
  let analysis = {};
  try {
    analysis = JSON.parse(row.analysisJson) || {};
  } catch {
    analysis = {};
  }
  return {
    analysis,
    targetRole: row.targetRole || "",
    jobContext: row.jobContext || "",
    resumeText: row.sourceText || row.rawResumeText || ""
  };
}
