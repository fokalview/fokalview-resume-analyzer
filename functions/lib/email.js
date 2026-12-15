// Transactional email through Resend (https://resend.com/docs/api-reference/emails/send-email).
// Email is best effort: a missing configuration or a failed send never breaks the
// request that triggered it. Callers get a small status object to report or log.

const RESEND_ENDPOINT = "https://api.resend.com/emails";

export function emailConfigured(env) {
  return Boolean(env?.RESEND_API_KEY && env?.EMAIL_FROM);
}

export async function sendEmail(env, { to, subject, html, text, idempotencyKey }) {
  if (!emailConfigured(env)) return { status: "skipped", reason: "not_configured" };
  if (!to) return { status: "skipped", reason: "no_recipient" };

  const headers = {
    Authorization: `Bearer ${env.RESEND_API_KEY}`,
    "Content-Type": "application/json"
  };
  // Resend sends an email only once per key within 24 hours, so retries never double-send.
  if (idempotencyKey) headers["Idempotency-Key"] = String(idempotencyKey).slice(0, 256);

  const payload = { from: env.EMAIL_FROM, to: [to], subject, html, text };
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
