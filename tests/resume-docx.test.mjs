import assert from 'node:assert/strict';
import { test } from 'node:test';
import JSZip from 'jszip';
import { buildResumeDocx, resumeDocxFileName } from '../src/lib/resumeDocx.ts';
import { RESUME_TEMPLATES, resumeTemplate } from '../src/lib/resumeTemplates.ts';

const draft = {
  name: 'Jordan Lee',
  headline: 'Data Analyst',
  contact: ['Rochester, NY', 'jordan.lee@example.test', '(585) 555-0142'],
  summary: 'Student data assistant who cleans enrollment data in Excel and builds weekly reports that advisors use to reach students.',
  sections: [
    { heading: 'Experience', entries: [{ title: 'Student Data Assistant', organization: 'Monroe Community College', location: 'Rochester, NY', dates: '2023 - 2025', bullets: ['Cleaned enrollment spreadsheets in Excel for 3 departments each week', 'Built weekly reports that advisors used to contact students'] }], lines: [] },
    { heading: 'Skills', entries: [], lines: ['Technical: Excel, Python', 'Customer service'] },
    { heading: 'Education', entries: [{ title: 'Associate of Science, Computer Science', organization: 'Monroe Community College', location: '', dates: '2025', bullets: [] }], lines: [] }
  ],
  changes: ['Moved Skills above Education.'],
  gaps: [{ item: 'SQL', question: 'Where have you used SQL?' }]
};

const decode = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
// Reads the document the way a plain-text resume parser does: each paragraph's text in order, tabs kept.
function paragraphs(xml) {
  return [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map(([paragraph]) =>
    [...paragraph.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:tab\/>/g)].map((match) => (match[1] === undefined ? '\t' : decode(match[1]))).join('')
  );
}
async function unpack(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const read = (path) => zip.file(path)?.async('string');
  return { zip, document: await read('word/document.xml'), styles: await read('word/styles.xml'), numbering: await read('word/numbering.xml'), core: await read('docProps/core.xml'), types: await read('[Content_Types].xml') };
}

const header = ['Jordan Lee', 'Data Analyst', 'Rochester, NY | jordan.lee@example.test | (585) 555-0142', 'Summary', draft.summary];
const bullets = ['Cleaned enrollment spreadsheets in Excel for 3 departments each week', 'Built weekly reports that advisors used to contact students'];
const skills = ['Skills', 'Technical: Excel, Python', 'Customer service'];

test('the classic template puts the employer and title on two lines, with dates and places at the right margin', async () => {
  const { document } = await unpack(await buildResumeDocx(draft, resumeTemplate('classic')));
  assert.deepEqual(paragraphs(document), [
    ...header,
    'Experience', 'Monroe Community College\tRochester, NY', 'Student Data Assistant\t2023 - 2025', ...bullets,
    ...skills,
    'Education', 'Monroe Community College', 'Associate of Science, Computer Science\t2025'
  ]);
});

test('the modern and compact templates put each job on one line with its dates at the right margin', async () => {
  for (const id of ['modern', 'compact']) {
    const { document } = await unpack(await buildResumeDocx(draft, resumeTemplate(id)));
    assert.deepEqual(paragraphs(document), [
      ...header,
      'Experience', 'Student Data Assistant, Monroe Community College, Rochester, NY\t2023 - 2025', ...bullets,
      ...skills,
      'Education', 'Associate of Science, Computer Science, Monroe Community College\t2025'
    ], id);
  }
});

test('empty parts of the draft add no empty lines', async () => {
  const bare = { ...draft, headline: '', contact: [], summary: '', sections: [draft.sections[1]] };
  const { document } = await unpack(await buildResumeDocx(bare, resumeTemplate('classic')));
  assert.deepEqual(paragraphs(document), ['Jordan Lee', ...skills]);
});

test('bullets are real Word list items, and nothing applicant tracking systems skip is used', async () => {
  for (const { id } of RESUME_TEMPLATES) {
    const { document, numbering } = await unpack(await buildResumeDocx(draft, resumeTemplate(id)));
    const listed = [...document.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].filter(([paragraph]) => /<w:numPr><w:ilvl w:val="0"\/><w:numId w:val="1"\/><\/w:numPr>/.test(paragraph)).map(([paragraph]) => paragraphs(paragraph)[0]);
    assert.deepEqual(listed, bullets, id);
    assert.match(numbering, /<w:num w:numId="1"><w:abstractNumId w:val="0"\/><\/w:num>/);
    assert.match(numbering, /<w:numFmt w:val="bullet"\/>/);
    for (const avoided of ['<w:tbl', '<w:txbxContent', '<w:drawing', '<w:pict', '<w:framePr', 'w:headerReference', 'w:footerReference', '<w:cols w:num']) {
      assert.equal(document.includes(avoided), false, `${id} uses ${avoided}`);
    }
  }
});

test('special characters are escaped in the XML and read back unchanged', async () => {
  const tricky = { ...draft, name: 'Jordan "JJ" O\'Lee & <Team>', sections: [{ heading: 'R&D', entries: [], lines: ['C++ & C#: 2 < 3 > 1'] }] };
  const { document } = await unpack(await buildResumeDocx(tricky, resumeTemplate('modern')));
  assert.ok(document.includes('Jordan &quot;JJ&quot; O&apos;Lee &amp; &lt;Team&gt;'));
  assert.deepEqual(paragraphs(document).slice(-2), ['R&D', 'C++ & C#: 2 < 3 > 1']);
  assert.equal(paragraphs(document)[0], 'Jordan "JJ" O\'Lee & <Team>');
});

test('every template is a US Letter page whose right tab stop sits at the right margin', async () => {
  for (const { id } of RESUME_TEMPLATES) {
    const { document, styles } = await unpack(await buildResumeDocx(draft, resumeTemplate(id)));
    assert.match(document, /<w:pgSz w:w="12240" w:h="15840"\/>/, id);
    const pageMargins = document.match(/<w:pgMar [^>]*\/>/)[0];
    const margin = (side) => Number(pageMargins.match(new RegExp(` w:${side}="(\\d+)"`))[1]);
    for (const side of ['top', 'right', 'bottom', 'left']) assert.ok(margin(side) >= 1080, `${id} ${side} margin is at least 0.75 inch`);
    const stops = [...styles.matchAll(/<w:tab w:val="right" w:pos="(\d+)"\/>/g)].map((match) => Number(match[1]));
    assert.ok(stops.length > 0, id);
    for (const stop of stops) assert.equal(stop, 12240 - margin('left') - margin('right'), id);
  }
});

test('the package is a clean Word file: content types first and no folder entries', async () => {
  const { zip, types } = await unpack(await buildResumeDocx(draft, resumeTemplate('classic')));
  const names = Object.keys(zip.files);
  assert.equal(names[0], '[Content_Types].xml');
  assert.equal(Object.values(zip.files).some((file) => file.dir), false);
  for (const part of ['_rels/.rels', 'word/document.xml', 'word/_rels/document.xml.rels', 'word/styles.xml', 'word/numbering.xml', 'word/settings.xml', 'docProps/core.xml']) {
    assert.ok(names.includes(part), part);
  }
  for (const part of ['/word/document.xml', '/word/styles.xml', '/word/numbering.xml', '/word/settings.xml', '/docProps/core.xml']) {
    assert.ok(types.includes(`PartName="${part}"`), part);
  }
});

test('the file lists the person as its author and never mentions SagittaIQ', async () => {
  const { zip, core } = await unpack(await buildResumeDocx(draft, resumeTemplate('compact')));
  assert.match(core, /<dc:creator>Jordan Lee<\/dc:creator>/);
  assert.match(core, /<dc:title>Jordan Lee Resume<\/dc:title>/);
  for (const name of Object.keys(zip.files)) assert.equal((await zip.file(name).async('string')).includes('SagittaIQ'), false, name);
});

test('download names keep only characters that are safe on every computer', () => {
  assert.equal(resumeDocxFileName('Jordan O\'Neil & Co.'), 'Jordan ONeil and Co Resume.docx');
  assert.equal(resumeDocxFileName('José Núñez'), 'José Núñez Resume.docx');
  assert.equal(resumeDocxFileName('  '), 'Resume.docx');
  assert.equal(resumeDocxFileName('a/b\\c:d*e?f"g<h>i|j'), 'abcdefghij Resume.docx');
});
