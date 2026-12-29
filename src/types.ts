export type Screen = "dashboard" | "upload" | "results" | "applications" | "import";

export type JobHandoff = {
  targetRole: string;
  jobContext: string;
  title: string;
  company: string;
  location: string;
  salary: string;
  url: string;
  notes: string;
  source: string;
};

export type ResumeProfile = {
  currentTitle: string;
  careerLevel: "Entry" | "Early Career" | "Mid Career" | "Senior" | "Leadership" | "Unknown";
  yearsExperienceEstimate: number;
  industries: string[];
  skills: {
    technical: string[];
    tools: string[];
    soft: string[];
  };
  workHistory: Array<{
    title: string;
    company: string;
    startDate: string;
    endDate: string;
    highlights: string[];
  }>;
  education: Array<{
    institution: string;
    credential: string;
    field: string;
  }>;
  certifications: string[];
  projects: string[];
  languages: string[];
  locationSignals: string[];
};

export type JobQualifications = {
  requiredSkills: string[];
  preferredSkills: string[];
  tools: string[];
  responsibilities: string[];
  education: string[];
  certifications: string[];
  experienceLevel: string;
  yearsExperience: string;
  employmentType: string;
  location: string;
  salary: string;
};

export type JobDetails = {
  title: string;
  company: string;
  location: string;
  salary: string;
  employmentType: string;
  workplaceType: string;
  sourceUrl: string;
};

export type ScoreAudit = {
  verdict: "reasonable" | "review";
  confidence: number;
  expectedMin: number;
  expectedMax: number;
  explanation: string;
  flags: string[];
  historicalContext: string;
};

export type ResumeAnalysis = {
  score: number;
  scoringVersion?: string;
  summary: string;
  profile?: ResumeProfile;
  jobDetails?: JobDetails;
  jobQualifications?: JobQualifications;
  scoreAudit?: ScoreAudit;
  orchestration?: {
    provider: string;
    stages: string[];
  };
  strengths: string[];
  improvements: Array<{
    title: string;
    detail: string;
      priority: "High" | "Medium" | "Low";
    }>;
  keywordAnalysis: {
    matched: string[];
    missing: string[];
  };
  sections: Array<{
    name: string;
    score: number;
    note: string;
  }>;
};

export type ResumeDraftEntry = {
  title: string;
  organization: string;
  location: string;
  dates: string;
  bullets: string[];
};

export type ResumeDraftSection = {
  heading: string;
  entries: ResumeDraftEntry[];
  lines: string[];
};

// An updated resume written by the resume writer from a saved review.
export type ResumeDraft = {
  name: string;
  headline: string;
  contact: string[];
  summary: string;
  sections: ResumeDraftSection[];
  changes: string[];
  gaps: Array<{ item: string; question: string }>;
};

// A detail in the draft that could not be found in the original resume.
export type ResumeReviewNote = {
  kind: "keyword" | "number" | "title" | "organization" | "skill";
  text: string;
};

// The person's reply to a missing-information question. The writer treats it as a fact.
export type ResumeAnswer = {
  item: string;
  question: string;
  answer: string;
};

// Writer code levels: writer = Writer AI (free Workers AI), pro = Claude Haiku, premium = Claude Sonnet.
export type WriterTier = "writer" | "pro" | "premium";

export type ResumeWriterResult = {
  draft: ResumeDraft;
  review: ResumeReviewNote[];
  draftId: string; // send back with answers to update this draft without using the code
  tier: WriterTier; // the level of the code that wrote this draft
  revisionsLeft: number;
  usesLeft: number;
  usesAllowed: number;
  expiresAt: string | null;
};
