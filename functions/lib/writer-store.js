import { tableColumns } from "../api/ids.js";

// Shared by the writer endpoint and the admin code list.

export async function writerTablesReady(db) {
  if (!db) return false;
  const [codes, events] = await Promise.all([tableColumns(db, "resume_writer_codes"), tableColumns(db, "resume_writer_events")]);
  return codes.has("code_hash") && codes.has("tier") && events.has("parent_id");
}

export function codeStatus(row, now = Date.now()) {
  if (row.revoked_at) return "revoked";
  if (row.expires_at && Date.parse(row.expires_at) <= now) return "expired";
  if (Number(row.uses) >= Number(row.max_uses)) return "used_up";
  return "active";
}

// D1 reports changed rows in result.meta.changes; other SQLite drivers use result.changes.
export function changedRows(result) {
  return Number(result?.meta?.changes ?? result?.changes ?? 0);
}

// Returns the new event's id. A 'written' event's id is the draft id the person can update.
export async function logWriterEvent(db, { codeId = null, userId, reportId = null, parentId = null, outcome }) {
  const id = `wevt_${crypto.randomUUID()}`;
  await db.prepare(
    "INSERT INTO resume_writer_events (id, code_id, user_id, report_id, parent_id, outcome, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(id, codeId, userId, reportId, parentId, outcome, new Date().toISOString())
    .run();
  return id;
}

export function json(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
