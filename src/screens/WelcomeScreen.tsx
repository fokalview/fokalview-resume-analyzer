import { useState } from "react";
import {
  ArrowRight,
  BriefcaseBusiness,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Download,
  FileSearch,
  LockKeyhole,
  Mail,
  Moon,
  Sun,
  Upload
} from "lucide-react";
import { ProductBrand } from "../components/BrandFamily";
import PublicSiteMenu from "../components/PublicSiteMenu";

type Props = {
  theme: "light" | "dark";
  onToggleTheme: () => void;
};

const BETA_STEPS = [
  {
    title: "Join the waitlist",
    detail: "Tell us about your goals so we can save your spot. It takes a couple of minutes.",
    Icon: ClipboardCheck
  },
  {
    title: "Get your invitation",
    detail: "When your spot opens, we email you a link to create your SagittaIQ account.",
    Icon: Mail
  },
  {
    title: "Create your account",
    detail: "Sign up with the email we invited, then sign in from any device.",
    Icon: LockKeyhole
  },
  {
    title: "Upload your resume",
    detail: "Add your current resume so SagittaIQ can build your career profile and evaluate readiness.",
    Icon: Upload
  },
  {
    title: "Analyze a target job",
    detail: "Paste a job description to compare its qualifications against your resume.",
    Icon: FileSearch
  },
  {
    title: "Track the opportunity",
    detail: "Save the role and update it as you apply, interview, receive an offer, or close the opportunity.",
    Icon: BriefcaseBusiness
  },
  {
    title: "Download your report",
    detail: "Keep a complete readiness report with your score, feedback, and prioritized improvements.",
    Icon: Download
  }
];

const AUTH_ERRORS: Record<string, string> = {
  denied: "Sign-in was cancelled. Sign in again when you're ready.",
  retry: "We couldn't finish signing you in. Please sign in again.",
  verify_email: "Verify your email address, then sign in again.",
  signin_failed: "Sign-in didn't work this time. Please try again.",
  unavailable: "Sign-in isn't available right now. Please try again in a few minutes."
};

export default function WelcomeScreen({ theme, onToggleTheme }: Props) {
  const [activeStep, setActiveStep] = useState(0);
  const authError = AUTH_ERRORS[new URLSearchParams(location.search).get("auth_error") || ""];

  const step = BETA_STEPS[activeStep];
  const isFirstStep = activeStep === 0;
  const isLastStep = activeStep === BETA_STEPS.length - 1;

  return (
    <main className="welcome-shell" data-theme={theme}>
      <PublicSiteMenu />
      <button className="theme-toggle" type="button" onClick={onToggleTheme}>
        {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        {theme === "dark" ? "Light mode" : "Dark mode"}
      </button>
      <section className="welcome-panel">
        <div className="welcome-intro">
        <ProductBrand product="career" inverse={theme === "dark"} />
        <p className="eyebrow">Private Beta</p>
        <h1>Compare your resume with the job you want.</h1>
        <p>
          Find your strengths, identify gaps, and track your next opportunity.
        </p>
        <div className="welcome-waitlist">
          <a className="primary-button" href="/waitlist">Join the waitlist <ArrowRight size={18} aria-hidden="true" /></a>
          <p>Get in line for early access. We'll email you when your spot opens.</p>
        </div>
        </div>
        <div className="welcome-access">
        <div className="welcome-entry">
          <h2>Welcome back</h2>
          <p>Have an account? Sign in from any device.</p>
          {authError && <p role="alert" className="error-message">{authError}</p>}
          <a className="primary-button" href="/api/auth/login">Sign in to SagittaIQ</a>
        </div>
        <p className="access-consent">By signing in, you accept the Beta Terms and Privacy Notice below.</p>
        <details className="terms-panel">
          <summary>Beta Terms and Privacy Notice</summary>
          <div>
            <h2>Private Beta Terms</h2>
            <p>
              SagittaIQ is a beta tool for career readiness review, opportunity matching,
              and job-fit feedback. It provides informational suggestions only and does not guarantee
              interviews, offers, employment, legal compliance, or applicant tracking system outcomes.
            </p>

            <h2>Data Use</h2>
            <p>
              Original uploaded resumes, career material text and available layout, opportunity context, generated workforce profiles, and analysis outputs are
              processed and may be retained during the beta to provide the service, support future
              review, track workforce-development progress, and improve the product. Uploading saves the original file; saving or analyzing retains a version with its job details, even if analysis fails. Saved copies can be downloaded by you and authorized administrators. Removing a review or opportunity does not remove its retained resume copy.
            </p>

            <h2>Sensitive Information</h2>
            <p>
              Users should not upload Social Security numbers, financial information, health
              information, government ID numbers, passwords, private credentials, or other sensitive
              information that is not needed for resume and workforce-development review.
            </p>

            <h2>De-Identification Limits</h2>
            <p>
              Direct identifiers are removed where practical, but career history, employers, education,
              rare skills, or project details may still be unique. Do not submit information you do not
              want processed.
            </p>

            <h2>User Rights and Requests</h2>
            <p>
              Beta users may request deletion of retained resumes and beta analysis records by contacting SagittaIQ.
              Access may be limited, suspended, or revoked during the beta.
            </p>
          </div>
        </details>
        </div>
        <div className="welcome-guide">
        <section className="beta-process-carousel" aria-labelledby="beta-process-title">
          <div className="beta-process-heading">
            <div>
              <p className="eyebrow">Your Beta Journey</p>
              <h2 id="beta-process-title">Know what happens next.</h2>
            </div>
            <span aria-label={`Step ${activeStep + 1} of ${BETA_STEPS.length}`}>
              {activeStep + 1}/{BETA_STEPS.length}
            </span>
          </div>
          <div className="beta-process-slide" aria-live="polite">
            <div className="beta-process-icon" aria-hidden="true">
              <step.Icon size={25} />
            </div>
            <div>
              <strong>{step.title}</strong>
              <p>{step.detail}</p>
            </div>
          </div>
          <div className="beta-process-controls">
            <button
              type="button"
              aria-label="Previous beta process step"
              onClick={() => setActiveStep((current) => Math.max(0, current - 1))}
              disabled={isFirstStep}
            >
              <ChevronLeft size={17} />
              Back
            </button>
            <div className="beta-process-dots" aria-label="Choose a beta process step">
              {BETA_STEPS.map((item, index) => (
                <button
                  key={item.title}
                  type="button"
                  className={index === activeStep ? "active" : ""}
                  aria-label={`Step ${index + 1}: ${item.title}`}
                  aria-current={index === activeStep ? "step" : undefined}
                  onClick={() => setActiveStep(index)}
                />
              ))}
            </div>
            {isLastStep ? (
              <a href="/waitlist">
                Join the waitlist
                <ClipboardCheck size={17} />
              </a>
            ) : (
              <button
                type="button"
                aria-label="Next beta process step"
                onClick={() => setActiveStep((current) => Math.min(BETA_STEPS.length - 1, current + 1))}
              >
                Next
                <ChevronRight size={17} />
              </button>
            )}
          </div>
        </section>
        <div className="welcome-trust-summary">
          <span><strong>Your progress returns with you.</strong> Resume analysis and opportunity activity are saved to your beta profile.</span>
          <span><strong>Your score is guidance.</strong> It estimates alignment and never predicts a hiring decision.</span>
          <a href="/data-and-privacy">Review data and privacy details</a>
        </div>


        </div>
      </section>
    </main>
  );
}
