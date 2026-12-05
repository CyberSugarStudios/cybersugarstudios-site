// A small Word (.docx) writer that runs in the browser: headings, paragraphs, lists, tables, images, links,
// and a footer with page numbers. It's what design documents are exported with; the files open in Word,
// Google Docs, Pages, and LibreOffice, and stay editable there.

// Sizes are in twips (1/1440 inch) unless they say EMU (1/914400 inch).
export const PAGE = { width: 12240, height: 15840, margin: 1440 };   // US Letter, 1-inch margins
export const CONTENT_WIDTH = PAGE.width - 2 * PAGE.margin;           // 6.5 inches
export const twipsToEmu = (t) => Math.round(t * 635);
export const pxToEmu = (px) => Math.round(px * 9525);                  // at 96 pixels an inch

const INK = '171717';
const PINK = 'E91C7B';
const MUTED = '6B6B6B';
const LINE = 'D9D2D6';

// Characters XML can't hold (control characters and unpaired surrogates) are dropped.
const BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
export const xmlText = (s) => String(s ?? '').replace(BAD, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const NS = {
  w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  pic: 'http://schemas.openxmlformats.org/drawingml/2006/picture',
};
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/**
 * Builds a Word document. Text comes as runs: a string, or a list of { text, b, i, caps, color, size
 * (half-points), link (a web address), anchor (a bookmark in the document) } and { br: true } for a line break.
 */
export class DocxWriter {
  constructor({ title = '', subject = '', creator = '', footer = '' } = {}) {
    Object.assign(this, { title, subject, creator, footer });
    this.body = [];
    this.rels = [];          // [{ id, type, target, external }]
    this.media = [];         // [{ name, bytes }]
    this.lists = 0;          // numbered lists started (each restarts at 1)
    this.drawings = 0;
    this.bookmarks = 0;
  }

  rel(type, target, external = false) {
    const id = `rId${this.rels.length + 10}`;
    this.rels.push({ id, type, target, external });
    return id;
  }

  /** Adds a JPEG or PNG; returns a reference to place it with image() or imageRun(). */
  addImage({ bytes, type = 'jpeg', w, h }) {
    const name = `image${this.media.length + 1}.${type === 'png' ? 'png' : 'jpeg'}`;
    this.media.push({ name, bytes });
    return { id: this.rel(`${REL}/image`, `media/${name}`), name, w, h };
  }

  // ---------- Building blocks, as XML ----------

  runs(content) {
    const list = typeof content === 'string' ? [{ text: content }] : (content ?? []);
    return list.map((r) => {
      if (!r) return '';
      if (typeof r === 'string') return this.run({ text: r });
      if (r.br) return '<w:r><w:br/></w:r>';
      if (r.xml) return r.xml;
      if (r.link) {
        const id = this.rel(`${REL}/hyperlink`, r.link, true);
        return `<w:hyperlink r:id="${id}" w:history="1">${this.run({ ...r, link: null, style: 'Hyperlink' })}</w:hyperlink>`;
      }
      if (r.anchor) return `<w:hyperlink w:anchor="${r.anchor}" w:history="1">${this.run({ ...r, anchor: null })}</w:hyperlink>`;
      return this.run(r);
    }).join('');
  }

  run({ text = '', b, i, caps, color, size, style }) {
    const p = [];
    if (style) p.push(`<w:rStyle w:val="${style}"/>`);
    if (b) p.push('<w:b/><w:bCs/>');
    if (i) p.push('<w:i/><w:iCs/>');
    if (caps) p.push('<w:caps/>');
    if (color) p.push(`<w:color w:val="${color}"/>`);
    if (size) p.push(`<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`);
    const rPr = p.length ? `<w:rPr>${p.join('')}</w:rPr>` : '';
    const parts = String(text).replace(/\r/g, '').split('\n').map((t) => `<w:t xml:space="preserve">${xmlText(t.replace(/\t/g, '    '))}</w:t>`);
    return `<w:r>${rPr}${parts.join('<w:br/>')}</w:r>`;
  }

  /**
   * A paragraph, as XML. Options: style, keepNext, pageBreakBefore, list ({ id, level }), align, after and
   * before (spacing, in twips), indent (left, in twips), and bookmark (a name that links can jump to).
   */
  paraXml(content, { style, keepNext, pageBreakBefore, list, align, after, before, indent, bookmark } = {}) {
    const p = [];
    if (style) p.push(`<w:pStyle w:val="${style}"/>`);
    if (keepNext) p.push('<w:keepNext/>');
    if (pageBreakBefore) p.push('<w:pageBreakBefore/>');
    if (list) p.push(`<w:numPr><w:ilvl w:val="${list.level ?? 0}"/><w:numId w:val="${list.id}"/></w:numPr>`);
    if (after != null || before != null) p.push(`<w:spacing${before != null ? ` w:before="${before}"` : ''}${after != null ? ` w:after="${after}"` : ''}/>`);
    if (indent) p.push(`<w:ind w:left="${indent}"/>`);
    if (align) p.push(`<w:jc w:val="${align}"/>`);
    const mark = bookmark ? ++this.bookmarks : 0;
    return `<w:p>${p.length ? `<w:pPr>${p.join('')}</w:pPr>` : ''}${mark ? `<w:bookmarkStart w:id="${mark}" w:name="${bookmark}"/>` : ''}`
      + `${this.runs(content)}${mark ? `<w:bookmarkEnd w:id="${mark}"/>` : ''}</w:p>`;
  }

  /** An inline picture, sized in EMU. */
  imageRun(img, cx, cy, descr = '') {
    const n = ++this.drawings;
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/>`
      + `<wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${n}" name="Picture ${n}" descr="${xmlText(descr)}"/>`
      + '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>'
      + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>'
      + `<pic:nvPicPr><pic:cNvPr id="${n}" name="${img.name}"/><pic:cNvPicPr/></pic:nvPicPr>`
      + `<pic:blipFill><a:blip r:embed="${img.id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
      + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>`
      + '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
  }

  /** The size (EMU) an image takes to fit within a width and height (twips), never bigger than it is. */
  static fit(img, maxW, maxH) {
    const w = pxToEmu(img.w || 800);
    const h = pxToEmu(img.h || 600);
    const s = Math.min(1, twipsToEmu(maxW) / w, twipsToEmu(maxH) / h);
    return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
  }

  /**
   * A table, as XML. `widths` are column widths (twips). Each row is { header, cells }, and each cell is
   * { paras: [paragraph XML], fill (hex), align: 'top' | 'center' | 'bottom' }. `lines`: 'grid' or 'none'.
   */
  tableXml({ widths, rows, lines = 'grid' }) {
    const edge = (side) => (lines === 'none' ? `<w:${side} w:val="nil"/>` : `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="${LINE}"/>`);
    const total = widths.reduce((a, b) => a + b, 0);
    const out = [`<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/>`,
      `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(edge).join('')}</w:tblBorders>`,
      '<w:tblLayout w:type="fixed"/>',
      `<w:tblCellMar><w:top w:w="${lines === 'none' ? 40 : 80}" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="${lines === 'none' ? 40 : 80}" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar>`,
      '<w:tblLook w:val="0000" w:firstRow="0" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr>',
      `<w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`];
    for (const row of rows) {
      out.push(`<w:tr><w:trPr><w:cantSplit/>${row.header ? '<w:tblHeader/>' : ''}</w:trPr>`);
      row.cells.forEach((c, i) => {
        const fill = c.fill ?? (row.header ? 'F4ECF0' : null);
        out.push(`<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/>${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''}${c.align ? `<w:vAlign w:val="${c.align}"/>` : ''}</w:tcPr>`);
        out.push(c.paras?.length ? c.paras.join('') : '<w:p/>');
        out.push('</w:tc>');
      });
      out.push('</w:tr>');
    }
    out.push('</w:tbl>');
    return out.join('');
  }

  // ---------- Adding to the document ----------

  add(xml) { this.body.push(xml); return this; }
  para(content, opts) { return this.add(this.paraXml(content, opts)); }
  heading(level, content, opts = {}) { return this.para(content, { ...opts, style: level === 0 ? 'Title' : `Heading${level}` }); }
  table(spec) { this.add(this.tableXml(spec)); return this.para('', { style: 'Spacer' }); }
  pageBreak() { return this.add('<w:p><w:r><w:br w:type="page"/></w:r></w:p>'); }
  /** A picture on its own line, fitted within maxW × maxH (twips). */
  image(img, { maxW = CONTENT_WIDTH, maxH = 6480, descr = '', align = 'center' } = {}) {
    const [cx, cy] = DocxWriter.fit(img, maxW, maxH);
    return this.para([{ xml: this.imageRun(img, cx, cy, descr) }], { align, after: 80 });
  }
  /** Bulleted or numbered items (each a list of runs). Numbered lists start at 1. */
  list(items, { ordered = false } = {}) {
    const id = ordered ? 2 + this.lists++ : 1;
    items.forEach((runs, i) => this.para(runs, { style: 'ListParagraph', list: { id }, after: i === items.length - 1 ? 120 : 40 }));
    return this;
  }

  // ---------- The file ----------

  /** The finished .docx, as a Blob. */
  toBlob() {
    const enc = new TextEncoder();
    const footerId = this.rel(`${REL}/footer`, 'footer1.xml');
    const files = [
      ['[Content_Types].xml', contentTypes()],
      ['_rels/.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
        + `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/>`
        + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
        + `<Relationship Id="rId3" Type="${REL}/extended-properties" Target="docProps/app.xml"/></Relationships>`],
      ['docProps/core.xml', coreProps(this)],
      ['docProps/app.xml', `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>CyberSugar Team Portal</Application></Properties>`],
      ['word/document.xml', `${HEAD}<w:document ${Object.entries(NS).map(([k, v]) => `xmlns:${k}="${v}"`).join(' ')}><w:body>${this.body.join('')}`
        + `<w:sectPr><w:footerReference w:type="default" r:id="${footerId}"/><w:pgSz w:w="${PAGE.width}" w:h="${PAGE.height}"/>`
        + `<w:pgMar w:top="${PAGE.margin}" w:right="${PAGE.margin}" w:bottom="${PAGE.margin}" w:left="${PAGE.margin}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`],
      ['word/_rels/document.xml.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
        + `<Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}/numbering" Target="numbering.xml"/>`
        + `<Relationship Id="rId3" Type="${REL}/settings" Target="settings.xml"/>`
        + this.rels.map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${xmlText(r.target)}"${r.external ? ' TargetMode="External"' : ''}/>`).join('')
        + '</Relationships>'],
      ['word/styles.xml', styles()],
      ['word/numbering.xml', numbering(this.lists)],
      ['word/settings.xml', `${HEAD}<w:settings xmlns:w="${NS.w}"><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/>`
        + '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>'],
      ['word/footer1.xml', `${HEAD}<w:ftr xmlns:w="${NS.w}" xmlns:r="${NS.r}"><w:p><w:pPr><w:pStyle w:val="Footer"/><w:jc w:val="right"/></w:pPr>`
        + `${this.footer ? this.run({ text: `${this.footer}  ·  ` }) : ''}<w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>`],
    ].map(([name, text]) => ({ name, data: enc.encode(text) }));
    for (const m of this.media) files.push({ name: `word/media/${m.name}`, data: m.bytes });
    return zipFiles(files, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  }
}

function contentTypes() {
  const main = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  const over = [
    ['/word/document.xml', `${main}.document.main+xml`], ['/word/styles.xml', `${main}.styles+xml`],
    ['/word/numbering.xml', `${main}.numbering+xml`], ['/word/settings.xml', `${main}.settings+xml`],
    ['/word/footer1.xml', `${main}.footer+xml`], ['/docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml'],
    ['/docProps/app.xml', 'application/vnd.openxmlformats-officedocument.extended-properties+xml'],
  ];
  return `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/>'
    + over.map(([p, t]) => `<Override PartName="${p}" ContentType="${t}"/>`).join('') + '</Types>';
}

function coreProps({ title, subject, creator }) {
  const at = `${new Date().toISOString().slice(0, 19)}Z`;
  return `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" `
    + 'xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
    + `<dc:title>${xmlText(title)}</dc:title><dc:subject>${xmlText(subject)}</dc:subject><dc:creator>${xmlText(creator)}</dc:creator>`
    + `<dcterms:created xsi:type="dcterms:W3CDTF">${at}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${at}</dcterms:modified></cp:coreProperties>`;
}

// Paragraph and character styles. Headings carry outline levels, so Word's navigation pane and Google Docs'
// outline list the document's sections and modules.
function styles() {
  const ps = (id, name, { basedOn = 'Normal', next, pPr = '', rPr = '', q = true } = {}) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>`
    + `${basedOn ? `<w:basedOn w:val="${basedOn}"/>` : ''}${next ? `<w:next w:val="${next}"/>` : ''}${q ? '<w:qFormat/>' : ''}`
    + `${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}</w:style>`;
  const sz = (n) => `<w:sz w:val="${n}"/><w:szCs w:val="${n}"/>`;
  const heading = (n, pPr, rPr) => ps(`Heading${n}`, `heading ${n}`, { next: 'Normal', pPr: `<w:keepNext/><w:keepLines/>${pPr}<w:outlineLvl w:val="${n - 1}"/>`, rPr });
  return `${HEAD}<w:styles xmlns:w="${NS.w}">`
    + '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/>'
    + `<w:color w:val="${INK}"/>${sz(21)}<w:lang w:val="en-US"/></w:rPr></w:rPrDefault>`
    + '<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
    + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
    + ps('Title', 'Title', { next: 'Normal', pPr: '<w:spacing w:before="120" w:after="120" w:line="240" w:lineRule="auto"/>', rPr: `<w:b/><w:bCs/>${sz(60)}` })
    + ps('Subtitle', 'Subtitle', { next: 'Normal', pPr: '<w:spacing w:after="240"/>', rPr: `<w:color w:val="555555"/>${sz(30)}` })
    + ps('ContentsTitle', 'Contents Title', { pPr: '<w:spacing w:after="160"/>', rPr: `<w:b/><w:bCs/>${sz(36)}` })
    + ps('Kicker', 'Kicker', { pPr: '<w:spacing w:after="60"/>', rPr: `<w:b/><w:bCs/><w:caps/><w:color w:val="${PINK}"/><w:spacing w:val="20"/>${sz(17)}` })
    + heading(1, `<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="${PINK}"/></w:pBdr><w:spacing w:before="0" w:after="200"/>`,
      `<w:b/><w:bCs/><w:caps/><w:color w:val="${PINK}"/><w:spacing w:val="20"/>${sz(22)}`)
    + heading(2, '<w:spacing w:before="360" w:after="80"/>', `<w:b/><w:bCs/>${sz(34)}`)
    + heading(3, '<w:spacing w:before="280" w:after="60"/>', `<w:b/><w:bCs/>${sz(27)}`)
    + heading(4, '<w:spacing w:before="200" w:after="60"/>', `<w:b/><w:bCs/><w:caps/><w:color w:val="${MUTED}"/><w:spacing w:val="10"/>${sz(17)}`)
    + heading(5, '<w:spacing w:before="160" w:after="60"/>', `<w:b/><w:bCs/>${sz(24)}`)
    + heading(6, '<w:spacing w:before="120" w:after="40"/>', `<w:b/><w:bCs/>${sz(21)}`)
    + ps('Summary', 'Summary', { pPr: '<w:spacing w:after="160"/>', rPr: `<w:i/><w:iCs/><w:color w:val="555555"/>` })
    + ps('Status', 'Status', { pPr: '<w:spacing w:after="80"/>', rPr: `<w:b/><w:bCs/><w:caps/><w:color w:val="${MUTED}"/>${sz(15)}` })
    + ps('Quote', 'Quote', { pPr: `<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="FFB7CF"/></w:pBdr><w:ind w:left="240"/>`, rPr: `<w:i/><w:iCs/><w:color w:val="555555"/>` })
    + ps('Caption', 'caption', { pPr: '<w:spacing w:after="80"/>', rPr: `<w:color w:val="${MUTED}"/>${sz(17)}` })
    + ps('Muted', 'Muted', { rPr: `<w:color w:val="${MUTED}"/>${sz(19)}` })
    + ps('TableText', 'Table Text', { pPr: '<w:spacing w:after="0" w:line="252" w:lineRule="auto"/>', rPr: sz(19) })
    + ps('ListParagraph', 'List Paragraph', { pPr: '<w:spacing w:after="40"/><w:ind w:left="360"/>' })
    + ps('Spacer', 'Spacer', { pPr: '<w:spacing w:after="0" w:line="120" w:lineRule="exact"/>', rPr: sz(8), q: false })
    + ps('Footer', 'footer', { rPr: `<w:color w:val="8A8A8A"/>${sz(16)}`, q: false })
    + '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="C4105F"/><w:u w:val="single"/></w:rPr></w:style>'
    + '</w:styles>';
}

// Bullets (list 1), and one numbered list definition that every numbered list restarts from (lists 2 and up).
function numbering(numbered) {
  const lvl = (fmt, text) => `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/>`
    + '<w:pPr><w:ind w:left="360" w:hanging="360"/></w:pPr></w:lvl>';
  const nums = ['<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>'];
  for (let i = 0; i < Math.max(1, numbered); i++) {
    nums.push(`<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`);
  }
  return `${HEAD}<w:numbering xmlns:w="${NS.w}">`
    + `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/>${lvl('bullet', '•')}</w:abstractNum>`
    + `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="singleLevel"/>${lvl('decimal', '%1.')}</w:abstractNum>`
    + `${nums.join('')}</w:numbering>`;
}

// ---------- Zip (stored, not compressed: the images are already compressed) ----------

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Packs files ([{ name, data: Uint8Array }]) into a zip, as a Blob. */
export function zipFiles(files, type = 'application/zip') {
  const enc = new TextEncoder();
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);          // names are UTF-8
    local.setUint16(8, 0, true);               // stored
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, f.data.length, true);
    local.setUint32(22, f.data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    parts.push(local, name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, time, true);
    c.setUint16(14, date, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, f.data.length, true);
    c.setUint32(24, f.data.length, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    central.push(c, name);
    offset += 30 + name.length + f.data.length;
  }
  const size = central.reduce((n, x) => n + x.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type });
}
