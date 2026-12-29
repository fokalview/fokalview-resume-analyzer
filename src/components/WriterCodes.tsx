import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { Copy, KeyRound, RefreshCw } from "lucide-react";
import { WRITER_LEVELS, writerLevel } from "../lib/writerLevels";
import type { WriterTier } from "../types";
import "../resume-writer.css";

type WriterCode = {
  id: string;
  tier: WriterTier;
  codeHint: string;
  emailHint: string;
  attachedTo: "email" | "first-use";
  claimed: boolean;
  note: string;
  maxUses: number;
  uses: number;
  status: "active" | "revoked" | "expired" | "used_up";
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
  events: Array<{ outcome: string; createdAt: string }>;
};

const STATUS: Record<WriterCode["status"], string> = { active: "Active", revoked: "Turned off", expired: "Expired", used_up: "Used up" };
const OUTCOME: Record<string, string> = {
  written: "Resume written",
  revised: "Draft updated with their answers",
  failed: "Writer failed, use given back",
  wrong_account: "Tried from a different account",
  revoked: "Tried after it was turned off",
  expired: "Tried after it expired",
  used_up: "Tried with no uses left"
};

const formatDate = (value: string | null) => (value ? new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Never");
const formatDateTime = (value: string) => new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// Admin: make resume writer codes, see how each is used, and turn codes off.
export function WriterCodes({ adminCode }: { adminCode: string }) {
  const id = useId();
  const [codes, setCodes] = useState<WriterCode[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [email, setEmail] = useState("");
  const [uses, setUses] = useState("3");
  const [days, setDays] = useState("30");
  const [note, setNote] = useState("");
  const [tier, setTier] = useState<WriterTier>("writer");
  const [claudeReady, setClaudeReady] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [created, setCreated] = useState("");
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState("");
  const [revoking, setRevoking] = useState("");
  const [revokeError, setRevokeError] = useState("");

  const call = useCallback(async (method: "GET" | "POST" | "PATCH", body?: unknown) => {
    const response = await fetch("/api/admin/resume-writer-codes", {
      method,
      headers: { "X-Admin-Access-Code": adminCode, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "The request did not finish. Try again.");
    return payload;
  }, [adminCode]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const payload = await call("GET");
      setCodes(payload.codes);
      setClaudeReady(payload.claudeReady !== false);
    } catch (failure) {
      setLoadError(failure instanceof Error ? failure.message : "Codes could not load.");
    } finally {
      setLoading(false);
    }
  }, [call]);

  useEffect(() => {
    void load();
  }, [load]);

  async function create(event: FormEvent) {
    event.preventDefault();
    setCreating(true);
    setCreateError("");
    setCreated("");
    setCopied(false);
    try {
      const payload = await call("POST", { tier, email: email.trim() || undefined, uses: Number(uses), expiresInDays: Number(days), note: note.trim() || undefined });
      setCreated(payload.code);
      setCodes((current) => [payload.record, ...(current || [])]);
      setEmail("");
      setNote("");
    } catch (failure) {
      setCreateError(failure instanceof Error ? failure.message : "The code could not be created.");
    } finally {
      setCreating(false);
    }
  }

  async function revoke(codeId: string) {
    setRevoking(codeId);
    setRevokeError("");
    try {
      const { record } = await call("PATCH", { id: codeId, action: "revoke" });
      setCodes((current) => (current || []).map((code) => (code.id === codeId ? { ...record, events: code.events } : code)));
      setConfirming("");
    } catch (failure) {
      setRevokeError(failure instanceof Error ? failure.message : "The code could not be turned off.");
    } finally {
      setRevoking("");
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(created);
      setCopied(true);
    } catch {
      setCreateError("Copying failed. Select the code and copy it instead.");
    }
  }

  return (
    <div className="writer-codes">
      <form className="writer-codes-form" onSubmit={create} aria-labelledby={`${id}-make`}>
        <div>
          <h2 id={`${id}-make`}>Make a code</h2>
          <p>A code lets someone have SagittaIQ rewrite their resume from one of their saved reviews. Each rewrite uses the code once, and the code's level decides which AI writes.</p>
        </div>
        <fieldset className="resume-template-options writer-codes-levels" aria-describedby={claudeReady ? undefined : `${id}-level-warning`}>
          <legend>Level</legend>
          {WRITER_LEVELS.map((level) => (
            <label key={level.id} className="resume-template-option">
              <input type="radio" name={`${id}-level`} value={level.id} checked={tier === level.id} onChange={() => setTier(level.id)} />
              <strong>{level.label}</strong>
              <small>{level.detail}</small>
            </label>
          ))}
        </fieldset>
        {!claudeReady && tier !== "writer" && (
          <p id={`${id}-level-warning`} className="writer-codes-warning">
            Pro and Premium codes need the Claude API key, and it isn't set up yet. You can still make the code: it won't be used up, and it starts working once the key is added.
          </p>
        )}
        <div className="writer-codes-fields">
          <div className="writer-codes-field writer-codes-email">
            <label htmlFor={`${id}-email`}>Email (optional)</label>
            <input id={`${id}-email`} type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="off" aria-describedby={`${id}-email-hint`} />
            <small id={`${id}-email-hint`}>Only someone signed in with this email can use it. Leave it blank and the code goes to the first account that uses it.</small>
          </div>
          <div className="writer-codes-field">
            <label htmlFor={`${id}-uses`}>Uses allowed</label>
            <input id={`${id}-uses`} type="number" min={1} max={25} step={1} required value={uses} onChange={(event) => setUses(event.target.value)} />
          </div>
          <div className="writer-codes-field">
            <label htmlFor={`${id}-days`}>Days until it expires</label>
            <input id={`${id}-days`} type="number" min={1} max={365} step={1} required value={days} onChange={(event) => setDays(event.target.value)} />
          </div>
          <div className="writer-codes-field writer-codes-note">
            <label htmlFor={`${id}-note`}>Note (optional)</label>
            <input id={`${id}-note`} value={note} maxLength={120} onChange={(event) => setNote(event.target.value)} placeholder="Who it's for, or where you gave it out" />
          </div>
        </div>
        <div className="writer-codes-actions">
          <button type="submit" className="workspace-primary" disabled={creating}>
            <KeyRound size={16} aria-hidden="true" /> {creating ? "Creating…" : "Create code"}
          </button>
        </div>
        {createError && <p role="alert" className="error-message">{createError}</p>}
      </form>

      {created && (
          <div className="writer-code-created">
            <label htmlFor={`${id}-created`}>New writer code</label>
            <div>
              <input id={`${id}-created`} readOnly value={created} onFocus={(event) => event.currentTarget.select()} />
              <button type="button" className="workspace-quiet" onClick={copy}><Copy size={15} aria-hidden="true" /> {copied ? "Copied" : "Copy"}</button>
            </div>
            <p role="status">Copy it now. SagittaIQ keeps only a scrambled version, so it can't show this code again.</p>
          </div>
        )}

      <section className="writer-codes-list" aria-labelledby={`${id}-codes`}>
        <div className="writer-codes-list-head">
          <h2 id={`${id}-codes`}>Codes</h2>
          <button type="button" className="workspace-quiet" onClick={() => void load()} disabled={loading}><RefreshCw size={15} aria-hidden="true" className={loading ? "spin" : undefined} /> Refresh</button>
        </div>
        {loadError && <p role="alert" className="error-message">{loadError}</p>}
        {revokeError && <p role="alert" className="error-message">{revokeError}</p>}
        {codes === null && !loadError && <p role="status">Loading codes…</p>}
        {codes?.length === 0 && <p className="writer-codes-empty">No codes yet. Make one above.</p>}
        {codes?.map((code) => (
          <article key={code.id} className="writer-code-card" aria-label={`Code ending ${code.codeHint}`}>
            <div className="writer-code-head">
              <strong>…{code.codeHint}</strong>
              <span className={`writer-code-level ${code.tier}`}>{writerLevel(code.tier).label}</span>
              <span className={`writer-code-status ${code.status}`}>{STATUS[code.status]}</span>
            </div>
            <dl>
              <div><dt>Writes with</dt><dd>{writerLevel(code.tier).detail}</dd></div>
              <div><dt>For</dt><dd>{code.attachedTo === "email" ? code.emailHint : code.claimed ? "The first account that used it" : "First account to use it"}</dd></div>
              <div><dt>Uses</dt><dd>{code.uses} of {code.maxUses} used</dd></div>
              <div><dt>Expires</dt><dd>{formatDate(code.expiresAt)}</dd></div>
              <div><dt>Last used</dt><dd>{code.lastUsedAt ? formatDateTime(code.lastUsedAt) : "Not yet"}</dd></div>
              {code.note && <div className="writer-code-note"><dt>Note</dt><dd>{code.note}</dd></div>}
            </dl>
            {code.events.length > 0 && (
              <details>
                <summary>Recent activity ({code.events.length})</summary>
                <ul>{code.events.map((event, index) => <li key={index}>{OUTCOME[event.outcome] || event.outcome} · {formatDateTime(event.createdAt)}</li>)}</ul>
              </details>
            )}
            {code.status === "active" && (confirming === code.id ? (
              <div className="writer-code-confirm">
                <span>Turn this code off? It stops working right away.</span>
                <button type="button" className="workspace-primary writer-code-danger" onClick={() => void revoke(code.id)} disabled={revoking === code.id}>Yes, turn it off</button>
                <button type="button" className="workspace-quiet" onClick={() => setConfirming("")}>Keep it</button>
              </div>
            ) : (
              <button type="button" className="workspace-quiet" onClick={() => setConfirming(code.id)}>Turn off</button>
            ))}
          </article>
        ))}
      </section>
    </div>
  );
}
