// SagittaIQ's own resume templates. All three follow the same rules that keep a resume
// readable by applicant tracking systems: one column, real text (no tables, text boxes,
// images, headers or footers), standard section headings and common fonts. They differ
// only in look and in how much fits on a page.

export type ResumeTemplateId = "classic" | "modern" | "compact";

export type ResumeTemplate = {
  id: ResumeTemplateId;
  label: string;
  description: string;
  font: string; // font name written into the Word file
  cssFont: string; // the same look for the on-screen preview
  bodySize: number; // points
  nameSize: number;
  headingSize: number;
  margin: number; // inches, all four sides
  lineSpacing: number; // 1 = single
  align: "center" | "left"; // name and contact block
  headingCaps: boolean;
  headingRule: boolean; // thin line under each section heading
  accent: string; // name and heading color, hex without #
  // stacked: employer (bold) and place on one line, title (italic) and dates below.
  // inline: title, employer and place on one line, dates at the right margin.
  entryLayout: "stacked" | "inline";
  space: { heading: number; entry: number; bullet: number }; // points before each
};

export const RESUME_TEMPLATES: ResumeTemplate[] = [
  {
    id: "classic",
    label: "Classic",
    description: "Centered name, ruled headings, employer and title on two lines. Fits almost any role.",
    font: "Calibri",
    cssFont: "Calibri, Carlito, \"Segoe UI\", Arial, sans-serif",
    bodySize: 11,
    nameSize: 18,
    headingSize: 11,
    margin: 1,
    lineSpacing: 1.08,
    align: "center",
    headingCaps: true,
    headingRule: true,
    accent: "111111",
    entryLayout: "stacked",
    space: { heading: 12, entry: 6, bullet: 1 }
  },
  {
    id: "modern",
    label: "Modern",
    description: "Left-aligned name, blue headings, one line per job. Good for business and tech.",
    font: "Arial",
    cssFont: "Arial, \"Liberation Sans\", Helvetica, sans-serif",
    bodySize: 10.5,
    nameSize: 20,
    headingSize: 12,
    margin: 0.8,
    lineSpacing: 1.08,
    align: "left",
    headingCaps: false,
    headingRule: false,
    accent: "1F4E79",
    entryLayout: "inline",
    space: { heading: 12, entry: 6, bullet: 1 }
  },
  {
    id: "compact",
    label: "Compact",
    description: "Serif type and tighter spacing to keep more on one page. Good for students.",
    font: "Georgia",
    cssFont: "Georgia, \"DejaVu Serif\", \"Times New Roman\", serif",
    bodySize: 10.5,
    nameSize: 16,
    headingSize: 10.5,
    margin: 0.75,
    lineSpacing: 1,
    align: "center",
    headingCaps: true,
    headingRule: true,
    accent: "222222",
    entryLayout: "inline",
    space: { heading: 8, entry: 4, bullet: 0 }
  }
];

export function resumeTemplate(id: string): ResumeTemplate {
  return RESUME_TEMPLATES.find((template) => template.id === id) || RESUME_TEMPLATES[0];
}
