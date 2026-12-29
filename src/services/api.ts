import type { ResumeAnalysis, ResumeAnswer, ResumeWriterResult } from "../types";
import type { ResumePosition } from "./resumeSources";
import { getStoredAccessCode, getStoredUserEmail } from "./access";

export async function analyzeResume(input: {
  sourceId?: string;
  resumeText: string;
  targetRole: string;
  jobContext: string;
  jobQualifications?: ResumeAnalysis["jobQualifications"];
  scoreHistory?: Array<{ score: number; scoringVersion?: string; analyzedAt: string }>;
}): Promise<ResumeAnalysis> {
  const response = await fetch("/api/analyze", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Beta-Access-Code": getStoredAccessCode(),
      "X-FokalView-User-Email": getStoredUserEmail()
    },
    body: JSON.stringify(input)
  });

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "Could not analyze resume.");
  }

  return payload as ResumeAnalysis;
}

// Rewrites the resume behind a saved review. A first write needs a writer code; the server
// counts a use only when a draft is written. Sending draftId with answers updates that
// draft instead, without using the code.
export async function writeResume(input: { reportId: string; code?: string; draftId?: string; answers?: ResumeAnswer[] }): Promise<ResumeWriterResult> {
  const response = await fetch("/api/resume-writer", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "The resume writer couldn't finish. Try again.");
  return payload as ResumeWriterResult;
}

export async function saveResumeRecord(input: {
  sourceId?: string;
  resumeText: string;
  targetRole: string;
  jobContext: string;
  analysis: ResumeAnalysis;
  retainRawResumeText: boolean;
  opportunityId?: string;
  resumeLabel?: string;
}) {
  const clientId = getClientId();
  const response = await fetch("/api/resume-records", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Beta-Access-Code": getStoredAccessCode(),
      "X-FokalView-User-Email": getStoredUserEmail(),
      "X-FokalView-Client-ID": clientId
    },
    body: JSON.stringify({
      consent: true,
      consentVersion: "workforce-resume-profile-v1",
      sourceId: input.sourceId,
      resumeText: input.resumeText,
      targetRole: input.targetRole,
      jobContext: input.jobContext,
      profile: input.analysis.profile,
      analysis: input.analysis,
      retainRawResumeText: input.retainRawResumeText,
      opportunityId: input.opportunityId,
      resumeLabel: input.resumeLabel
    })
  });

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "Could not save resume record.");
  }

  return payload as { ok: boolean; id: string; reportId?: string; savedAt: string };
}

export type ApplicationRecord = {
  id: string;
  applicationId?: string;
  title: string;
  company: string;
  location: string;
  salary: string;
  status: string;
  jobDescription: string;
  jobQualifications?: ResumeAnalysis["jobQualifications"];
  notes: string;
  url: string;
  source: string;
  createdAt: string;
  updatedAt: string;
  syncedAt?: string;
  latestReadinessScore?: number;
  latestAnalysis?: ResumeAnalysis;
  analysisHistory?: Array<{ score: number; scoringVersion?: string; analyzedAt: string; improvements: ResumeAnalysis["improvements"] }>;
  analysisCount?: number;
  lastAnalyzedAt?: string;
};

export type ResumeRecord = {
  sourceId?: string;
  position?: ResumePosition;
  jobContext?: string;
  id: string;
  reportId?: string;
  userId: string;
  targetRole: string;
  profile: ResumeAnalysis["profile"];
  analysis: ResumeAnalysis;
  rawResumeRetained: boolean;
  dataCategory: string;
  consentVersion: string;
  capturedAt: string;
  updatedAt: string;
  opportunityId?: string;
  resumeLabel?: string;
};

export async function getResumeRecords() {
  const clientId = getClientId();
  const response = await fetch("/api/resume-records", {
    headers: {
      "X-Beta-Access-Code": getStoredAccessCode(),
      "X-FokalView-User-Email": getStoredUserEmail(),
      "X-FokalView-Client-ID": clientId
    }
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "Could not load resume history.");
  }

  return payload.records as ResumeRecord[];
}

export async function getApplications() {
  const clientId = getClientId();
  const response = await fetch("/api/applications", {
    headers: {
      "X-Beta-Access-Code": getStoredAccessCode(),
      "X-FokalView-User-Email": getStoredUserEmail(),
      "X-FokalView-Client-ID": clientId
    }
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "Could not load applications.");
  }

  return payload.applications as ApplicationRecord[];
}

export async function saveApplicationRecord(input: Omit<ApplicationRecord, "id" | "createdAt" | "updatedAt"> & { id?: string }) {
  const now = new Date().toISOString();
  const application = {
    ...input,
    id: input.id || crypto.randomUUID(),
    createdAt: now,
    updatedAt: now
  };
  const clientId = getClientId();
  const response = await fetch("/api/applications", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Beta-Access-Code": getStoredAccessCode(),
      "X-FokalView-User-Email": getStoredUserEmail(),
      "X-FokalView-Client-ID": clientId
    },
    body: JSON.stringify({
      consent: true,
      consentVersion: "ferpa-minimum-necessary-v1",
      application
    })
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "Could not save application.");
  }

  return { ...application, id: payload.id, applicationId: payload.applicationId, syncedAt: payload.syncedAt } as ApplicationRecord;
}

export async function updateApplicationStatus(id: string, status: string) {
  const clientId = getClientId();
  const response = await fetch("/api/applications", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "X-Beta-Access-Code": getStoredAccessCode(),
      "X-FokalView-User-Email": getStoredUserEmail(),
      "X-FokalView-Client-ID": clientId
    },
    body: JSON.stringify({ id, status })
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "Could not update application.");
  }

  return payload as { ok: boolean; id: string; status: string; updatedAt: string };
}

export async function deleteApplicationRecord(id: string) {
  const clientId = getClientId();
  const params = new URLSearchParams({ id });
  const response = await fetch(`/api/applications?${params}`, {
    method: "DELETE",
    headers: {
      "X-Beta-Access-Code": getStoredAccessCode(),
      "X-FokalView-User-Email": getStoredUserEmail(),
      "X-FokalView-Client-ID": clientId
    }
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "Could not delete application.");
  }

  return payload as { ok: boolean };
}

export async function getCurrentUser() {
  const clientId = getClientId();
  const response = await fetch("/api/me", {
    headers: {
      "X-Beta-Access-Code": getStoredAccessCode(),
      "X-FokalView-User-Email": getStoredUserEmail(),
      "X-FokalView-Client-ID": clientId
    }
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "Could not load user profile.");
  }

  return payload as { userId: string; candidateId?: string; identifierType: "email" | "client" | "verified_email"; verified?: boolean };
}

export async function recordUserEvent(input: {
  eventType: string;
  eventSource?: string;
  pagePath?: string;
  sessionId?: string;
  durationSeconds?: number;
  campaign?: string;
  metadata?: Record<string, string | number | boolean | undefined>;
}) {
  const clientId = getClientId();
  const response = await fetch("/api/events", {
    method: "POST",
    keepalive: true,
    headers: {
      "Content-Type": "application/json",
      "X-Beta-Access-Code": getStoredAccessCode(),
      "X-FokalView-User-Email": getStoredUserEmail(),
      "X-FokalView-Client-ID": clientId
    },
    body: JSON.stringify(input)
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || "Could not save event.");
  }
}

export function getClientId() {
  const storageKey = "fokalview_client_id";
  const existing = localStorage.getItem(storageKey);
  if (existing) return existing;

  const next = crypto.randomUUID();
  localStorage.setItem(storageKey, next);
  return next;
}
