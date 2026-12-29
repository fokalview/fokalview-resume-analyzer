import type { ResumeDraft, ResumeDraftEntry } from "../types";
import type { ResumeTemplate } from "./resumeTemplates";

// Builds a Word (.docx) resume from a writer draft. The file is plain WordprocessingML:
// one column of real paragraphs, built-in heading styles, real bulleted lists and a right
// tab stop for dates. No tables, text boxes, images, headers or footers, which
// applicant tracking systems often skip or scramble.

export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const PAGE = { width: 12240, height: 15840 }; // US Letter in twentieths of a point
const LIST = "<w:numPr><w:ilvl w:val=\"0\"/><w:numId w:val=\"1\"/></w:numPr>";
const TAB = "<w:r><w:tab/></w:r>";

export async function buildResumeDocx(draft: ResumeDraft, template: ResumeTemplate, now = new Date()): Promise<Uint8Array> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  // createFolders: false keeps folder entries out of the package; Word has refused files
  // with them when opened through some cloud services.
  const add = (path: string, xml: string) => zip.file(path, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${xml}`, { createFolders: false });
  add("[Content_Types].xml", CONTENT_TYPES);
  add("_rels/.rels", PACKAGE_RELATIONSHIPS);
  add("docProps/core.xml", coreProperties(draft, now));
  add("word/document.xml", documentXml(draft, template));
  add("word/_rels/document.xml.rels", DOCUMENT_RELATIONSHIPS);
  add("word/styles.xml", stylesXml(template));
  add("word/numbering.xml", NUMBERING);
  add("word/settings.xml", SETTINGS);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

// Letters of any language, digits, spaces, dots, dashes and underscores only.
export function resumeDocxFileName(name: string): string {
  const safe = name
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N} ._-]/gu, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s.]+|[\s.]+$/g, "");
  return safe ? `${safe} Resume.docx` : "Resume.docx";
}

function documentXml(draft: ResumeDraft, template: ResumeTemplate): string {
  const body: string[] = [];
  if (draft.name) body.push(paragraph("ResumeName", run(draft.name)));
  if (draft.headline) body.push(paragraph("ResumeHeadline", run(draft.headline)));
  if (draft.contact.length) body.push(paragraph("ResumeContact", run(draft.contact.join(" | "))));
  if (draft.summary) body.push(paragraph("Heading1", run("Summary")), paragraph("ResumeBody", run(draft.summary)));
  for (const section of draft.sections) {
    body.push(paragraph("Heading1", run(section.heading)));
    for (const entry of section.entries) {
      body.push(...entryParagraphs(entry, template));
      for (const bullet of entry.bullets) body.push(paragraph("ResumeBullet", run(bullet), LIST));
    }
    for (const line of section.lines) body.push(paragraph("ResumeBody", labeledLine(line)));
  }
  const margin = twips(template.margin);
  const section = `<w:sectPr><w:pgSz w:w="${PAGE.width}" w:h="${PAGE.height}"/><w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>`;
  return `<w:document xmlns:w="${W}"><w:body>${body.join("")}${section}</w:body></w:document>`;
}

function entryParagraphs(entry: ResumeDraftEntry, template: ResumeTemplate): string[] {
  const right = (value: string) => (value ? TAB + run(value) : "");
  if (template.entryLayout === "stacked" && entry.organization && entry.title) {
    return [
      paragraph("ResumeEntry", run(entry.organization, { bold: true }) + right(entry.location)),
      paragraph("ResumeEntryDetail", run(entry.title, { italic: true }) + right(entry.dates))
    ];
  }
  const parts = [entry.title, entry.organization, entry.location].filter(Boolean);
  if (!parts.length && !entry.dates) return [];
  const [lead = "", ...rest] = parts;
  return [paragraph("ResumeEntry", (lead ? run(lead, { bold: true }) : "") + (rest.length ? run(`, ${rest.join(", ")}`) : "") + right(entry.dates))];
}

// "Technical: Python, Excel" -> bold label, then the list.
function labeledLine(line: string): string {
  const match = line.match(/^([^:]{1,40}):\s+(.+)$/);
  return match ? run(`${match[1]}:`, { bold: true }) + run(` ${match[2]}`) : run(line);
}

function paragraph(style: string, runs: string, properties = ""): string {
  return `<w:p><w:pPr><w:pStyle w:val="${style}"/>${properties}</w:pPr>${runs}</w:p>`;
}

function run(text: string, format: { bold?: boolean; italic?: boolean } = {}): string {
  const properties = `${format.bold ? "<w:b/><w:bCs/>" : ""}${format.italic ? "<w:i/><w:iCs/>" : ""}`;
  return `<w:r>${properties ? `<w:rPr>${properties}</w:rPr>` : ""}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function stylesXml(template: ResumeTemplate): string {
  const half = (points: number) => Math.round(points * 2);
  const twentieths = (points: number) => Math.round(points * 20);
  const size = (points: number) => `<w:sz w:val="${half(points)}"/><w:szCs w:val="${half(points)}"/>`;
  const font = template.font;
  const align = `<w:jc w:val="${template.align}"/>`;
  const tabs = `<w:tabs><w:tab w:val="right" w:pos="${PAGE.width - 2 * twips(template.margin)}"/></w:tabs>`;
  const rule = template.headingRule ? `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="${template.accent}"/></w:pBdr>` : "";
  const style = (id: string, name: string, pPr: string, rPr = "", extra = "") =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>${extra}<w:qFormat/><w:pPr>${pPr}</w:pPr>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}</w:style>`;
  return `<w:styles xmlns:w="${W}">`
    + `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}"/><w:color w:val="222222"/>${size(template.bodySize)}<w:lang w:val="en-US"/></w:rPr></w:rPrDefault>`
    + `<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="${Math.round(240 * template.lineSpacing)}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>`
    + style("ResumeName", "Resume Name", `<w:keepNext/><w:spacing w:after="40"/>${align}`, `<w:b/><w:bCs/><w:color w:val="${template.accent}"/>${size(template.nameSize)}`)
    + style("ResumeHeadline", "Resume Headline", `<w:keepNext/><w:spacing w:after="20"/>${align}`, `<w:color w:val="${template.accent}"/>${size(template.bodySize + 1)}`)
    + style("ResumeContact", "Resume Contact", `<w:keepNext/>${align}`)
    + style("Heading1", "heading 1", `<w:keepNext/><w:keepLines/>${rule}<w:spacing w:before="${twentieths(template.space.heading)}" w:after="60"/><w:outlineLvl w:val="0"/>`, `<w:b/><w:bCs/>${template.headingCaps ? "<w:caps/>" : ""}<w:color w:val="${template.accent}"/>${size(template.headingSize)}`, "<w:uiPriority w:val=\"9\"/>")
    + style("ResumeEntry", "Resume Entry", `<w:keepNext/><w:keepLines/>${tabs}<w:spacing w:before="${twentieths(template.space.entry)}"/>`)
    + style("ResumeEntryDetail", "Resume Entry Detail", `<w:keepNext/><w:keepLines/>${tabs}`)
    + style("ResumeBullet", "Resume Bullet", `<w:spacing w:before="${twentieths(template.space.bullet)}"/>`)
    + style("ResumeBody", "Resume Body", "<w:spacing w:before=\"20\"/>")
    + "</w:styles>";
}

function coreProperties(draft: ResumeDraft, now: Date): string {
  const stamp = now.toISOString().replace(/\.\d{3}Z$/, "Z");
  const name = draft.name.trim();
  return "<cp:coreProperties xmlns:cp=\"http://schemas.openxmlformats.org/package/2006/metadata/core-properties\" xmlns:dc=\"http://purl.org/dc/elements/1.1/\" xmlns:dcterms=\"http://purl.org/dc/terms/\" xmlns:dcmitype=\"http://purl.org/dc/dcmitype/\" xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\">"
    + `<dc:title>${escapeXml(name ? `${name} Resume` : "Resume")}</dc:title><dc:creator>${escapeXml(name)}</dc:creator>`
    + `<dcterms:created xsi:type="dcterms:W3CDTF">${stamp}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${stamp}</dcterms:modified>`
    + "</cp:coreProperties>";
}

function twips(inches: number): number {
  return Math.round(inches * 1440);
}

function escapeXml(value: string): string {
  return value
    // Characters XML 1.0 cannot hold, including unpaired surrogates.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const CONTENT_TYPES = "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\">"
  + "<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/>"
  + "<Default Extension=\"xml\" ContentType=\"application/xml\"/>"
  + "<Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/>"
  + "<Override PartName=\"/word/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml\"/>"
  + "<Override PartName=\"/word/numbering.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml\"/>"
  + "<Override PartName=\"/word/settings.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml\"/>"
  + "<Override PartName=\"/docProps/core.xml\" ContentType=\"application/vnd.openxmlformats-package.core-properties+xml\"/>"
  + "</Types>";

const PACKAGE_RELATIONSHIPS = "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">"
  + "<Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"word/document.xml\"/>"
  + "<Relationship Id=\"rId2\" Type=\"http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties\" Target=\"docProps/core.xml\"/>"
  + "</Relationships>";

const DOCUMENT_RELATIONSHIPS = "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">"
  + "<Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/>"
  + "<Relationship Id=\"rId2\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering\" Target=\"numbering.xml\"/>"
  + "<Relationship Id=\"rId3\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings\" Target=\"settings.xml\"/>"
  + "</Relationships>";

const NUMBERING = `<w:numbering xmlns:w="${W}">`
  + "<w:abstractNum w:abstractNumId=\"0\"><w:multiLevelType w:val=\"singleLevel\"/>"
  + "<w:lvl w:ilvl=\"0\"><w:start w:val=\"1\"/><w:numFmt w:val=\"bullet\"/><w:lvlText w:val=\"•\"/><w:lvlJc w:val=\"left\"/><w:pPr><w:ind w:left=\"360\" w:hanging=\"220\"/></w:pPr></w:lvl>"
  + "</w:abstractNum><w:num w:numId=\"1\"><w:abstractNumId w:val=\"0\"/></w:num></w:numbering>";

const SETTINGS = `<w:settings xmlns:w="${W}"><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/>`
  + "<w:compat><w:compatSetting w:name=\"compatibilityMode\" w:uri=\"http://schemas.microsoft.com/office/word\" w:val=\"15\"/></w:compat></w:settings>";
