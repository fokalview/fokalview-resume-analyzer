import { useMemo, type CSSProperties, type ReactNode } from "react";
import type { ResumeTemplate } from "../lib/resumeTemplates";
import type { ResumeDraft, ResumeDraftEntry } from "../types";

type Mark = (text: string) => ReactNode;

// On-screen version of the Word file: same order, same text, same template choices.
// Details flagged by the writer's check are highlighted where they appear.
export function ResumePreview({ draft, template, flagged }: { draft: ResumeDraft; template: ResumeTemplate; flagged: string[] }) {
  const mark = useMemo(() => highlighter(flagged), [flagged]);
  const style = {
    "--resume-font": template.cssFont,
    "--resume-body": `${template.bodySize}pt`,
    "--resume-name": `${template.nameSize}pt`,
    "--resume-heading": `${template.headingSize}pt`,
    "--resume-accent": `#${template.accent}`,
    "--resume-margin": `${template.margin}in`,
    "--resume-line": String(template.lineSpacing * 1.15),
    "--resume-align": template.align,
    "--resume-heading-space": `${template.space.heading}pt`,
    "--resume-entry-space": `${template.space.entry}pt`,
    "--resume-bullet-space": `${template.space.bullet}pt`
  } as CSSProperties;
  const classes = ["resume-paper", `template-${template.id}`, template.headingCaps ? "heading-caps" : "", template.headingRule ? "heading-rule" : ""].filter(Boolean).join(" ");

  return (
    <section className={classes} data-template={template.id} aria-label="Resume preview" style={style}>
      {draft.name && <p className="resume-name">{mark(draft.name)}</p>}
      {draft.headline && <p className="resume-headline">{mark(draft.headline)}</p>}
      {draft.contact.length > 0 && <p className="resume-contact">{mark(draft.contact.join(" | "))}</p>}
      {draft.summary && <><h4>Summary</h4><p>{mark(draft.summary)}</p></>}
      {draft.sections.map((section, index) => (
        <div key={`${section.heading}-${index}`}>
          <h4>{mark(section.heading)}</h4>
          {section.entries.map((entry, entryIndex) => <Entry key={entryIndex} entry={entry} template={template} mark={mark} />)}
          {section.lines.map((line, lineIndex) => <LabeledLine key={lineIndex} line={line} mark={mark} />)}
        </div>
      ))}
    </section>
  );
}

function Entry({ entry, template, mark }: { entry: ResumeDraftEntry; template: ResumeTemplate; mark: Mark }) {
  const right = (value: string) => (value ? <span className="resume-entry-right">{mark(value)}</span> : null);
  const bullets = entry.bullets.length > 0 && <ul>{entry.bullets.map((bullet, index) => <li key={index}>{mark(bullet)}</li>)}</ul>;
  if (template.entryLayout === "stacked" && entry.organization && entry.title) {
    return (
      <div className="resume-entry">
        <p className="resume-entry-line"><strong>{mark(entry.organization)}</strong>{right(entry.location)}</p>
        <p className="resume-entry-line resume-entry-detail"><em>{mark(entry.title)}</em>{right(entry.dates)}</p>
        {bullets}
      </div>
    );
  }
  const [lead, ...rest] = [entry.title, entry.organization, entry.location].filter(Boolean);
  return (
    <div className="resume-entry">
      {(lead || entry.dates) && (
        <p className="resume-entry-line">
          <span>{lead && <strong>{mark(lead)}</strong>}{rest.length > 0 && <>, {mark(rest.join(", "))}</>}</span>
          {right(entry.dates)}
        </p>
      )}
      {bullets}
    </div>
  );
}

function LabeledLine({ line, mark }: { line: string; mark: Mark }) {
  const match = line.match(/^([^:]{1,40}):\s+(.+)$/);
  return <p className="resume-line">{match ? <><strong>{mark(match[1])}:</strong> {mark(match[2])}</> : mark(line)}</p>;
}

function highlighter(terms: string[]): Mark {
  const unique = [...new Set(terms.map((term) => term.trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!unique.length) return (text) => text;
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(${unique.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\p{N}])`, "giu");
  return (text) => text.split(pattern).map((part, index) => (index % 2 ? <mark key={index}>{part}</mark> : part));
}
