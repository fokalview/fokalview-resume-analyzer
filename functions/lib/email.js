// Transactional email through Resend (https://resend.com/docs/api-reference/emails/send-email).
// Email is best effort: a missing configuration or a failed send never breaks the
// request that triggered it. Callers get a small status object to report or log.

const RESEND_ENDPOINT = "https://api.resend.com/emails";

export function emailConfigured(env) {
  return Boolean(env?.RESEND_API_KEY && env?.EMAIL_FROM);
}

// A setting such as OWNER_NOTIFY_EMAIL may list several addresses separated by commas
// or semicolons. Repeats are dropped, and Resend takes at most 50 recipients per email.
export function emailList(value) {
  const seen = new Set();
  const list = [];
  for (const part of String(value || "").split(/[,;]/)) {
    const address = part.trim();
    if (!address.includes("@") || seen.has(address.toLowerCase())) continue;
    seen.add(address.toLowerCase());
    list.push(address);
  }
  return list.slice(0, 50);
}

export async function sendEmail(env, { to, subject, html, text, idempotencyKey }) {
  if (!emailConfigured(env)) return { status: "skipped", reason: "not_configured" };
  const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (!recipients.length) return { status: "skipped", reason: "no_recipient" };

  const headers = {
    Authorization: `Bearer ${env.RESEND_API_KEY}`,
    "Content-Type": "application/json"
  };
  // Resend sends an email only once per key within 24 hours, so retries never double-send.
  if (idempotencyKey) headers["Idempotency-Key"] = String(idempotencyKey).slice(0, 256);

  const payload = { from: env.EMAIL_FROM, to: recipients, subject, html, text };
  if (env.EMAIL_REPLY_TO) payload.reply_to = env.EMAIL_REPLY_TO;

  try {
    const response = await fetch(RESEND_ENDPOINT, { method: "POST", headers, body: JSON.stringify(payload) });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return { status: "failed", httpStatus: response.status, detail: detail.slice(0, 300) };
    }
    const data = await response.json().catch(() => ({}));
    return { status: "sent", id: data?.id || "" };
  } catch (error) {
    return { status: "failed", detail: error instanceof Error ? error.message : "Network error" };
  }
}

export function appOrigin(env) {
  return String(env?.APP_ORIGIN || "https://sagittaiq.com").replace(/\/+$/, "");
}
