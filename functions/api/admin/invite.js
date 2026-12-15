import { ensureBetaInvitation } from "../../lib/workos.js";
import { appOrigin, sendEmail } from "../../lib/email.js";
import { welcomeInviteEmail } from "../../lib/email-templates.js";

// Approves a waitlist contact: creates (or reuses) their WorkOS invitation, emails them a
// welcome with the link to create their account, and records the invitation in their
// follow-up plan.

function json(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}

function authorize(request, env) {
  const supplied = request.headers.get("X-Admin-Access-Code");
  if (!env.ADMIN_ACCESS_CODE && !env.OWNER_ACCESS_CODE) return json({ error: "Admin access is not configured." }, 503);
  if (!supplied || (supplied !== env.ADMIN_ACCESS_CODE && supplied !== env.OWNER_ACCESS_CODE)) {
    return json({ error: "Invalid admin access code." }, 401);
  }
  if (!env.DB) return json({ error: "Waitlist storage is unavailable." }, 503);
  return null;
}

export async function onRequestPost({ request, env }) {
  const denied = authorize(request, env);
  if (denied) return denied;

  let leadId = "";
  try {
    const body = await request.json();
    leadId = typeof body?.leadId === "string" ? body.leadId.trim() : "";
  } catch {
    return json({ error: "Send valid JSON." }, 400);
  }
  if (!leadId || leadId.length > 200) return json({ error: "Choose a waitlist contact to invite." }, 400);

  const lead = await env.DB.prepare("SELECT id, name, email FROM waitlist_signups WHERE id = ?").bind(leadId).first().catch(() => null);
  if (!lead) return json({ error: "Waitlist contact not found." }, 404);
  const email = String(lead.email || "").trim().toLowerCase();
  if (!email) return json({ error: "This contact has no email address to invite." }, 422);

  let invitation;
  try {
    invitation = await ensureBetaInvitation(env, email);
  } catch {
    return json({ error: "WorkOS could not create the invitation. Please try again." }, 502);
  }
  if (invitation.status === "unavailable") return json({ error: "Sign-in is not configured, so invitations cannot be sent." }, 503);

  let welcomeEmail = { status: "skipped", reason: "account_exists" };
  if (invitation.status !== "account_exists") {
    if (!invitation.acceptInvitationUrl) {
      welcomeEmail = { status: "skipped", reason: "no_link" };
    } else {
      const message = welcomeInviteEmail({ name: lead.name, acceptUrl: invitation.acceptInvitationUrl, origin: appOrigin(env) });
      // Repeat clicks within a minute send once; a deliberate resend later sends again.
      const minute = Math.floor(Date.now() / 60000);
      welcomeEmail = await sendEmail(env, { to: email, ...message, idempotencyKey: `welcome-invite/${invitation.invitationId}/${minute}` });
    }
  }

  if (invitation.status !== "account_exists") await markInvited(env.DB, leadId).catch(() => null);

  return json({
    status: invitation.status,
    email,
    acceptInvitationUrl: invitation.acceptInvitationUrl || "",
    expiresAt: invitation.expiresAt || "",
    welcomeEmail: { status: welcomeEmail.status, reason: welcomeEmail.reason || "" }
  });
}

// The follow-up table only allows its original statuses, so an invitation moves a New contact
// to Contacted and adds a dated note. Later stages keep their status.
async function markInvited(db, leadId) {
  const latest = await db.prepare(
    `SELECT revision, status, owner, notes, next_followup_date AS nextFollowUpDate
     FROM waitlist_outreach WHERE lead_id = ? ORDER BY revision DESC LIMIT 1`
  ).bind(leadId).first();
  const now = new Date().toISOString();
  const note = `Invited to SagittaIQ on ${now.slice(0, 10)}.`;
  const previousNotes = latest?.notes || "";
  if (previousNotes.includes(note)) return;
  const revision = latest?.revision || 0;
  const status = !latest?.status || latest.status === "New" ? "Contacted" : latest.status;
  const notes = (previousNotes ? `${previousNotes}\n${note}` : note).slice(-5000);
  // Conditional insert, like the follow-up editor, so a concurrent edit is never overwritten.
  await db.prepare(
    `INSERT INTO waitlist_outreach (id, lead_id, revision, status, owner, notes, last_contact_date, next_followup_date, created_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
     WHERE (SELECT COALESCE(MAX(revision), 0) FROM waitlist_outreach WHERE lead_id = ?) = ?`
  ).bind(
    crypto.randomUUID(), leadId, revision + 1, status, latest?.owner || "", notes,
    now.slice(0, 10), latest?.nextFollowUpDate || "", now, leadId, revision
  ).run();
}
