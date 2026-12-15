import { useState } from "react";
import { Copy, Send } from "lucide-react";

type InviteResult = {
  status: "invitation_sent" | "invitation_pending" | "account_exists";
  email: string;
  acceptInvitationUrl: string;
  expiresAt: string;
  welcomeEmail: { status: "sent" | "skipped" | "failed"; reason?: string };
};

function describe(result: InviteResult) {
  if (result.status === "account_exists") return `${result.email} already has an account and can sign in now.`;
  if (result.welcomeEmail.status === "sent") {
    return result.status === "invitation_pending"
      ? `${result.email} was already invited. The welcome email was sent again.`
      : `Invitation sent. ${result.email} will get the welcome email with their sign-up link.`;
  }
  const why = result.welcomeEmail.status === "failed" ? "the welcome email failed to send" : "email isn't set up yet";
  return `Invitation created, but ${why}. Copy the sign-up link below and send it yourself.`;
}

export function InviteButton({ leadId, adminCode, onInvited }: { leadId: string; adminCode: string; onInvited?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<InviteResult | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function invite() {
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      const response = await fetch("/api/admin/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Admin-Access-Code": adminCode },
        body: JSON.stringify({ leadId })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "The invitation could not be sent.");
      setResult(payload as InviteResult);
      onInvited?.();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The invitation could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    if (!result?.acceptInvitationUrl) return;
    try {
      await navigator.clipboard.writeText(result.acceptInvitationUrl);
      setCopied(true);
    } catch {
      setError("Copying failed. Select the link and copy it instead.");
    }
  }

  const showLink = Boolean(result?.acceptInvitationUrl) && result?.welcomeEmail.status !== "sent" && result?.status !== "account_exists";

  return (
    <div className="invite-panel">
      <button type="button" className="workspace-primary" onClick={invite} disabled={busy}>
        <Send size={16} aria-hidden="true" /> {busy ? "Inviting..." : result ? "Invite again" : "Invite to SagittaIQ"}
      </button>
      {result && <p role="status">{describe(result)}</p>}
      {showLink && (
        <div className="invite-link">
          <input readOnly value={result!.acceptInvitationUrl} aria-label="Sign-up link" onFocus={(event) => event.currentTarget.select()} />
          <button type="button" className="workspace-quiet" onClick={copyLink}><Copy size={15} aria-hidden="true" /> {copied ? "Copied" : "Copy link"}</button>
        </div>
      )}
      {error && <p role="alert" className="error-message">{error}</p>}
    </div>
  );
}
