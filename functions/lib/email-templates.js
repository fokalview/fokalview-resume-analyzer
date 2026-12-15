// Plain, mobile-friendly emails. Every value that came from a person is escaped.

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function firstName(name) {
  const first = String(name || "").trim().split(/\s+/)[0] || "";
  return first.slice(0, 60);
}

function layout({ heading, paragraphs, button, list, footer }) {
  const body = paragraphs.map((text) => `<p style="margin:0 0 16px;font-size:16px;line-height:24px;color:#1f2933;">${text}</p>`).join("");
  const items = list?.length
    ? `<ul style="margin:0 0 16px;padding-left:20px;font-size:16px;line-height:24px;color:#1f2933;">${list.map((item) => `<li>${item}</li>`).join("")}</ul>`
    : "";
  const cta = button
    ? `<p style="margin:24px 0;"><a href="${escapeHtml(button.href)}" style="display:inline-block;padding:12px 22px;border-radius:8px;background:#1d4ed8;color:#ffffff;font-size:16px;font-weight:600;text-decoration:none;">${escapeHtml(button.label)}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;padding:0;background:#f4f6f8;">
<div style="max-width:560px;margin:0 auto;padding:32px 24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<p style="margin:0 0 24px;font-size:14px;font-weight:700;letter-spacing:0.04em;color:#1d4ed8;">SAGITTAIQ</p>
<div style="background:#ffffff;border-radius:12px;padding:28px 24px;">
<h1 style="margin:0 0 16px;font-size:22px;line-height:30px;color:#111827;">${heading}</h1>
${body}${items}${cta}${footer ? `<p style="margin:16px 0 0;font-size:14px;line-height:20px;color:#52606d;">${footer}</p>` : ""}
</div>
<p style="margin:24px 0 0;font-size:12px;line-height:18px;color:#7b8794;">SagittaIQ &middot; sagittaiq.com</p>
</div></body></html>`;
}

export function waitlistThankYouEmail({ name, origin }) {
  const greeting = firstName(name) ? `Hi ${firstName(name)},` : "Hi there,";
  const subject = "You're on the SagittaIQ waitlist";
  const text = [
    greeting,
    "",
    "Thanks for joining the SagittaIQ waitlist. You're on the list.",
    "",
    "SagittaIQ compares your resume with the jobs you want, shows your strengths and gaps, and keeps every application in one place.",
    "",
    "We're letting people in a few at a time. When your spot opens, we'll email you a link to create your account.",
    "",
    "The SagittaIQ team",
    origin
  ].join("\n");
  const html = layout({
    heading: "You're on the list",
    paragraphs: [
      escapeHtml(greeting),
      "Thanks for joining the SagittaIQ waitlist.",
      "SagittaIQ compares your resume with the jobs you want, shows your strengths and gaps, and keeps every application in one place.",
      "We're letting people in a few at a time. When your spot opens, we'll email you a link to create your account."
    ],
    footer: "The SagittaIQ team"
  });
  return { subject, text, html };
}

export function welcomeInviteEmail({ name, acceptUrl, origin }) {
  const greeting = firstName(name) ? `Hi ${firstName(name)},` : "Hi there,";
  const subject = "You're in: welcome to SagittaIQ";
  const text = [
    greeting,
    "",
    "Good news: your spot in SagittaIQ is ready.",
    "",
    `Create your account: ${acceptUrl}`,
    "",
    "Sign up with this email address. The link expires in 7 days.",
    "",
    "Once you're in, you can:",
    "- Upload your resume",
    "- Compare it with a job you want",
    "- Track your applications in one place",
    "",
    `Already have an account? Sign in any time at ${origin}`,
    "",
    "The SagittaIQ team"
  ].join("\n");
  const html = layout({
    heading: "Welcome to SagittaIQ",
    paragraphs: [
      escapeHtml(greeting),
      "Good news: your spot in SagittaIQ is ready."
    ],
    button: { href: acceptUrl, label: "Create your account" },
    list: ["Upload your resume", "Compare it with a job you want", "Track your applications in one place"],
    footer: `Sign up with this email address. The link expires in 7 days. Already have an account? <a href="${escapeHtml(origin)}" style="color:#1d4ed8;">Sign in</a>.`
  });
  return { subject, text, html };
}

export function ownerSignupNoticeEmail({ signup, origin }) {
  const who = signup.name || signup.email;
  const subject = `New waitlist signup: ${String(who).slice(0, 80)}`;
  const rows = [
    ["Name", signup.name],
    ["Email", signup.email],
    ["Type", signup.userType],
    ["Role", signup.role],
    ["Organization", signup.organization || signup.schoolName]
  ].filter(([, value]) => value);
  const text = [
    "Someone joined the SagittaIQ waitlist.",
    "",
    ...rows.map(([label, value]) => `${label}: ${value}`),
    "",
    `Review and invite them: ${origin}/admin`
  ].join("\n");
  const html = layout({
    heading: "New waitlist signup",
    paragraphs: rows.map(([label, value]) => `<strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}`),
    button: { href: `${origin}/admin`, label: "Review and invite" }
  });
  return { subject, text, html };
}
