import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Download, FileText, LoaderCircle, MessageSquarePlus } from "lucide-react";
import { InlineNotice } from "./ExperienceUI";
import { ResumePreview } from "./ResumePreview";
import { RESUME_TEMPLATES, resumeTemplate, type ResumeTemplateId } from "../lib/resumeTemplates";
import { writerLevel } from "../lib/writerLevels";
import { writeResume } from "../services/api";
import type { ResumeAnalysis, ResumeAnswer, ResumeReviewNote, ResumeWriterResult } from "../types";
import "../resume-writer.css";

type Question = { key: string; item: string; question: string };

const NOTE_TEXT: Record<ResumeReviewNote["kind"], (text: string) => string> = {
  number: (text) => `${text} isn't in your original resume. Keep it only if it's accurate.`,
  keyword: (text) => `"${text}" comes from the job posting. Keep it only if it's true for you.`,
  title: (text) => `The title "${text}" isn't in your original resume.`,
  organization: (text) => `"${text}" isn't an employer or school in your original resume.`,
  skill: (text) => `"${text}" isn't in your original resume. Keep it only if you have this skill.`
};

const questionKey = (item: string) => item.trim().toLowerCase();

// Before the first draft, ask about what the review says is missing: the most important
// improvements and the job keywords the resume doesn't show.
function questionsFromReview(analysis: ResumeAnalysis): Question[] {
  const improvements = analysis.improvements
    .filter((improvement) => improvement.priority === "High")
    .slice(0, 3)
    .map((improvement) => ({ key: questionKey(improvement.title), item: improvement.title, question: improvement.detail }));
  const keywords = analysis.keywordAnalysis.missing
    .slice(0, 4)
    .map((keyword) => ({ key: questionKey(keyword), item: keyword, question: `The job asks for ${keyword}. Have you used it? Where, and what did you do with it?` }));
  return unique([...improvements, ...keywords]).slice(0, 6);
}

function unique(questions: Question[]): Question[] {
  const seen = new Set<string>();
  return questions.filter((question) => question.key && !seen.has(question.key) && seen.add(question.key));
}

// Rewrites the resume behind this saved review. A writer code unlocks it. Answers to the
// missing-information questions go into the next draft; updating a draft with answers,
// switching templates and downloading never use the code again.
export function ResumeWriter({ reportId, analysis }: { reportId: string; analysis: ResumeAnalysis }) {
  const id = useId();
  const reviewQuestions = useMemo(() => questionsFromReview(analysis), [analysis]);
  const [code, setCode] = useState("");
  const [templateId, setTemplateId] = useState<ResumeTemplateId>("classic");
  const [busy, setBusy] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [updateError, setUpdateError] = useState("");
  const [result, setResult] = useState<ResumeWriterResult | null>(null);
  const [asked, setAsked] = useState<Record<string, Question>>(() => Object.fromEntries(reviewQuestions.map((question) => [question.key, question])));
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [lastSent, setLastSent] = useState("");
  const resultRef = useRef<HTMLDivElement>(null);
  const template = resumeTemplate(templateId);

  // Everything the person has answered so far is sent each time, so no answer drops out
  // of a later draft.
  const answerList: ResumeAnswer[] = Object.entries(answers)
    .filter(([key, answer]) => answer.trim() && asked[key])
    .map(([key, answer]) => ({ item: asked[key].item, question: asked[key].question, answer: answer.trim() }));
  const questions = result
    ? unique([...answerList.map((answer) => asked[questionKey(answer.item)]), ...result.draft.gaps.map((gap) => ({ key: questionKey(gap.item), item: gap.item, question: gap.question }))])
    : reviewQuestions;
  const canUpdate = Boolean(result && result.revisionsLeft > 0 && answerList.length && JSON.stringify(answerList) !== lastSent);

  // Bring the new draft into view below the report tabs, which stick to the top of the screen.
  useEffect(() => {
    const target = resultRef.current;
    if (!result || !target) return;
    const tabs = document.querySelector(".report-tabs");
    target.style.scrollMarginTop = `${(tabs?.getBoundingClientRect().height || 0) + 16}px`;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }, [result]);

  if (!reportId) {
    return (
      <div className="report-view">
        <InlineNotice tone="warning" title="Save this review first">
          This review wasn't saved, so the writer can't use it. Run the review again to save it, then come back here.
        </InlineNotice>
      </div>
    );
  }

  function remember(next: ResumeWriterResult) {
    setAsked((current) => ({ ...current, ...Object.fromEntries(next.draft.gaps.map((gap) => [questionKey(gap.item), { key: questionKey(gap.item), item: gap.item, question: gap.question }])) }));
    setResult(next);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setError("");
    setUpdateError("");
    try {
      const sentAnswers = answerList;
      remember(await writeResume({ code: code.trim(), reportId, ...(sentAnswers.length ? { answers: sentAnswers } : {}) }));
      setLastSent(JSON.stringify(sentAnswers));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The resume writer couldn't finish. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function update() {
    if (!result || !canUpdate || updating) return;
    setUpdating(true);
    setUpdateError("");
    try {
      const sentAnswers = answerList;
      remember(await writeResume({ reportId, draftId: result.draftId, answers: sentAnswers }));
      setLastSent(JSON.stringify(sentAnswers));
    } catch (failure) {
      setUpdateError(failure instanceof Error ? failure.message : "The update didn't finish. Try again.");
    } finally {
      setUpdating(false);
    }
  }

  async function download() {
    if (!result) return;
    setDownloading(true);
    setError("");
    try {
      const { DOCX_MIME, buildResumeDocx, resumeDocxFileName } = await import("../lib/resumeDocx");
      const bytes = await buildResumeDocx(result.draft, template);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: DOCX_MIME }));
      const link = document.createElement("a");
      link.href = url;
      link.download = resumeDocxFileName(result.draft.name);
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError("The Word file couldn't be made. Try again.");
    } finally {
      setDownloading(false);
    }
  }

  const setAnswer = (key: string, value: string) => setAnswers((current) => ({ ...current, [key]: value }));
  const updatesLeft = result ? `${result.revisionsLeft} ${result.revisionsLeft === 1 ? "update" : "updates"} left for this draft.` : "";

  return (
    <div className="report-view resume-writer">
      <InlineNotice title="Your resume, rewritten for this job">
        SagittaIQ applies this review's recommendations using only facts from your resume and your answers below. Anything it can't back up is listed for you to fill in.
      </InlineNotice>

      <form className="resume-writer-form" onSubmit={submit}>
        <div className="resume-writer-code">
          <label htmlFor={`${id}-code`}>Writer code</label>
          <input
            id={`${id}-code`}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            aria-describedby={`${id}-code-hint`}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={40}
            placeholder="PRO-XXXX-XXXX-XXXX"
          />
          <small id={`${id}-code-hint`}>Codes start with their level: WRITER, PRO or PREMIUM. Each code covers a set number of rewrites. Adding answers, switching templates and downloading are free.</small>
        </div>

        <fieldset className="resume-template-options">
          <legend>Template</legend>
          {RESUME_TEMPLATES.map((option) => (
            <label key={option.id} className="resume-template-option">
              <input type="radio" name={`${id}-template`} value={option.id} checked={templateId === option.id} onChange={() => setTemplateId(option.id)} />
              <strong>{option.label}</strong>
              <small>{option.description}</small>
            </label>
          ))}
        </fieldset>

        {!result && questions.length > 0 && (
          <Questions id={id} questions={questions} answers={answers} onAnswer={setAnswer}
            intro="Optional. Answer what you can and the writer will use it in your first draft. Leave the rest blank." />
        )}

        <div className="resume-writer-actions">
          <button type="submit" className="primary-button" disabled={busy || !code.trim()}>
            {busy ? <LoaderCircle size={17} className="spin" aria-hidden="true" /> : <FileText size={17} aria-hidden="true" />}
            {busy ? "Writing your resume…" : result ? "Write a new version" : "Write my resume"}
          </button>
          {result && !busy && <small>A new version uses the code again.</small>}
        </div>
        {error && <p role="alert" className="error-message">{error}</p>}
      </form>

      {result && (
        <div className="resume-writer-result" ref={resultRef}>
          <div className="resume-writer-page">
            <div className="resume-writer-toolbar">
              <p role="status">
                Written with {writerLevel(result.tier).label}. {result.usesLeft > 0 ? `${result.usesLeft} of ${result.usesAllowed} uses left on this code.` : "This code has no uses left."}
              </p>
              <button type="button" className="secondary-action" onClick={download} disabled={downloading}>
                <Download size={17} aria-hidden="true" /> {downloading ? "Making the file…" : "Download Word file"}
              </button>
            </div>
            <ResumePreview draft={result.draft} template={template} flagged={result.review.map((note) => note.text)} />
          </div>

          <div className="resume-writer-notes">
            {result.review.length > 0 && (
              <section aria-labelledby={`${id}-check`} className="resume-writer-check">
                <h3 id={`${id}-check`}>Check these before you send it</h3>
                <p>These aren't in your original resume. They're highlighted in the preview.</p>
                <ul>{result.review.map((note) => <li key={`${note.kind}-${note.text}`}>{NOTE_TEXT[note.kind]?.(note.text) || note.text}</li>)}</ul>
              </section>
            )}
            {questions.length > 0 && (
              <Questions id={id} questions={questions} answers={answers} onAnswer={setAnswer}
                intro="The writer couldn't find these in your resume. Answer what's true and it will add them. Leave the rest blank.">
                <div className="resume-question-actions">
                  <button type="button" className="secondary-action" onClick={update} disabled={!canUpdate || updating}>
                    {updating ? <LoaderCircle size={17} className="spin" aria-hidden="true" /> : <MessageSquarePlus size={17} aria-hidden="true" />}
                    {updating ? "Adding your answers…" : "Add my answers to the resume"}
                  </button>
                  <small>{result.revisionsLeft > 0 ? `Adding answers doesn't use your code. ${updatesLeft}` : "This draft can't be updated again. Write a new version to keep going."}</small>
                  {updateError && <p role="alert" className="error-message">{updateError}</p>}
                </div>
              </Questions>
            )}
            {result.draft.changes.length > 0 && (
              <section aria-labelledby={`${id}-changes`}>
                <h3 id={`${id}-changes`}>What changed</h3>
                <ul>{result.draft.changes.map((change, index) => <li key={index}>{change}</li>)}</ul>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Questions({ id, questions, answers, onAnswer, intro, children }: {
  id: string;
  questions: Question[];
  answers: Record<string, string>;
  onAnswer: (key: string, value: string) => void;
  intro: string;
  children?: ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-questions`} className="resume-writer-questions">
      <h3 id={`${id}-questions`}>Fill in what's missing</h3>
      <p>{intro}</p>
      {questions.map((question, index) => (
        <div className="resume-question" key={question.key}>
          <label htmlFor={`${id}-answer-${index}`}>
            <strong>{question.item}</strong>
            <span>{question.question}</span>
          </label>
          <textarea
            id={`${id}-answer-${index}`}
            rows={2}
            maxLength={500}
            value={answers[question.key] || ""}
            onChange={(event) => onAnswer(question.key, event.target.value)}
            placeholder="Your answer. Leave it blank to skip."
          />
        </div>
      ))}
      {children}
    </section>
  );
}
