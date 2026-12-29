import { WRITER_TIERS, generateWriterCode, hashWriterCode, hashWriterEmail, maskEmail, normalizeEmail, normalizeWriterCode } from "../../lib/writer-codes.js";
import { changedRows, codeStatus, json, writerTablesReady } from "../../lib/writer-store.js";

// Admin: make resume writer codes, list them with their recent activity, and turn them off.
// Each code has a level: writer (free Workers AI), pro (Claude Haiku) or premium (Claude Sonnet).
// A new code is returned once, in the POST response. Only its hash is stored.

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY = 86400000;
const EVENTS_PER_CODE = 10;

function authorize(request, env) {
  const supplied = request.headers.get("X-Admin-Access-Code");
  if (!env.ADMIN_ACCESS_CODE && !env.OWNER_ACCESS_CODE) return json({ error: "Admin access is not configured." }, 503);
  if (!supplied || (supplied !== env.ADMIN_ACCESS_CODE && supplied !== env.OWNER_ACCESS_CODE)) {
    return json({ error: "Invalid admin access code." }, 401);
  }
  return null;
}

async function ready(request, env) {
  const denied = authorize(request, env);
  if (denied) return denied;
  if (!(await writerTablesReady(env.DB))) {
    return json({ error: "Resume writer codes need database migration 0022_resume_writer_codes.sql." }, 503);
  }
  return null;
}

function present(row, events = []) {
  return {
    id: row.id,
    tier: row.tier || "writer",
    codeHint: row.code_hint,
    emailHint: row.email_hint || "",
    attachedTo: row.email_hash ? "email" : "first-use",
    claimed: Boolean(row.user_id),
    note: row.note || "",
    maxUses: Number(row.max_uses),
    uses: Number(row.uses),
    status: codeStatus(row),
    createdAt: row.created_at,
    expiresAt: row.expires_at || null,
    revokedAt: row.revoked_at || null,
    lastUsedAt: row.last_used_at || null,
    events
  };
}

export async function onRequestGet({ request, env }) {
  const denied = await ready(request, env);
  if (denied) return denied;
  const codes = (await env.DB.prepare("SELECT * FROM resume_writer_codes ORDER BY created_at DESC, rowid DESC LIMIT 200").all()).results || [];
  const events = (await env.DB.prepare(
    `SELECT codeId, outcome, createdAt FROM (
       SELECT code_id AS codeId, outcome, created_at AS createdAt,
              ROW_NUMBER() OVER (PARTITION BY code_id ORDER BY created_at DESC, rowid DESC) AS position
       FROM resume_writer_events WHERE code_id IS NOT NULL
     ) WHERE position <= ?`
  ).bind(EVENTS_PER_CODE).all()).results || [];
  const byCode = new Map();
  for (const event of events) {
    if (!byCode.has(event.codeId)) byCode.set(event.codeId, []);
    byCode.get(event.codeId).push({ outcome: event.outcome, createdAt: event.createdAt });
  }
  // Pro and Premium codes need the Claude key; the admin page warns when it is missing.
  return json({ codes: codes.map((row) => present(row, byCode.get(row.id) || [])), claudeReady: Boolean(env.ANTHROPIC_API_KEY) });
}

export async function onRequestPost({ request, env }) {
  const denied = await ready(request, env);
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Send the code settings as JSON." }, 400);

  const email = body.email == null ? "" : normalizeEmail(body.email);
  if (email && (email.length > 254 || !EMAIL_PATTERN.test(email))) return json({ error: "Enter a valid email, or leave it blank so the first account to use the code gets it." }, 400);
  const maxUses = body.uses ?? 3;
  if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 25) return json({ error: "Uses must be a whole number from 1 to 25." }, 400);
  const days = body.expiresInDays ?? 30;
  if (!Number.isInteger(days) || days < 1 || days > 365) return json({ error: "Days until it expires must be a whole number from 1 to 365." }, 400);
  if (body.note != null && typeof body.note !== "string") return json({ error: "The note must be text." }, 400);
  const note = (body.note || "").trim();
  if (note.length > 120) return json({ error: "Keep the note to 120 characters or fewer." }, 400);
  const tier = body.tier ?? "writer";
  if (!WRITER_TIERS.includes(tier)) return json({ error: "Choose a level: Writer AI, Pro or Premium." }, 400);

  const now = new Date();
  const row = {
    id: `wcode_${crypto.randomUUID()}`,
    tier,
    code_hint: "",
    email_hash: email ? await hashWriterEmail(email) : null,
    email_hint: email ? maskEmail(email) : "",
    user_id: null,
    max_uses: maxUses,
    uses: 0,
    note,
    created_at: now.toISOString(),
    expires_at: new Date(now.getTime() + days * DAY).toISOString(),
    revoked_at: null,
    last_used_at: null
  };
  // A repeated code is astronomically unlikely; the unique hash index catches it anyway.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const code = generateWriterCode(tier);
    const codeHash = await hashWriterCode(normalizeWriterCode(code));
    row.code_hint = code.slice(-4);
    try {
      await env.DB.prepare(
        `INSERT INTO resume_writer_codes (id, tier, code_hash, code_hint, email_hash, email_hint, user_id, max_uses, uses, note, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?, 0, ?, ?, ?)`
      )
        .bind(row.id, row.tier, codeHash, row.code_hint, row.email_hash, row.email_hint, row.max_uses, row.note, row.created_at, row.expires_at)
        .run();
      return json({ code, record: present(row) }, 201);
    } catch (error) {
      if (!/unique/i.test(String(error?.message))) throw error;
    }
  }
  return json({ error: "The code could not be created. Try again." }, 500);
}

export async function onRequestPatch({ request, env }) {
  const denied = await ready(request, env);
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  const id = typeof body?.id === "string" ? body.id.trim() : "";
  if (!id || body?.action !== "revoke") return json({ error: "Send the code id and action \"revoke\"." }, 400);
  const result = await env.DB.prepare("UPDATE resume_writer_codes SET revoked_at = COALESCE(revoked_at, ?) WHERE id = ?")
    .bind(new Date().toISOString(), id)
    .run();
  if (!changedRows(result)) return json({ error: "That code was not found." }, 404);
  const row = await env.DB.prepare("SELECT * FROM resume_writer_codes WHERE id = ?").bind(id).first();
  return json({ record: present(row) });
}

export async function onRequestOptions() {
  return new Response(null, { status: 204 });
}
