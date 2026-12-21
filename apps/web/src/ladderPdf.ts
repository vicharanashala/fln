/**
 * PDF downloads for the worksheet ladder: one track, one skill, or everything. Made in the browser with no library:
 * the pictures are already JPEGs, and a PDF can hold a JPEG as it is.
 *
 * The ladder keeps each sheet as a small picture (about 260 px wide), so each sheet gets a page of its own,
 * labelled with its track, position and skill. Because the stored picture is small, a sheet enlarged to a full page looks soft.
 */
import type { LadderModel } from './ladder';

export interface PdfItem { jpeg: Uint8Array; width: number; height: number; caption: string }
export interface PdfSection { title: string; items: PdfItem[] }

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 36;
const COLS = 1;
const ROWS = 1;
const HEADER = 44;
const FOOTER = 28;
const CAPTION = 34;
const CAP_SIZE = 11;

/** Width and height of a JPEG, read from its start-of-frame marker; null when the bytes are not a JPEG. */
export function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const marker = b[i + 1];
    if (marker === 0xff) { i++; continue; }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = (b[i + 2] << 8) | b[i + 3];
    // SOF0..SOF15 except DHT (c4), JPG (c8) and DAC (cc) carry the size.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] };
    }
    i += 2 + len;
  }
  return null;
}

/** Text for a built-in PDF font: Latin-1 only, with brackets and backslashes escaped. Anything else becomes "?". */
export function pdfText(s: string): string {
  let out = '';
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 32) out += ' ';
    else if (c > 255) out += '?';
    else if (ch === '(' || ch === ')' || ch === '\\') out += `\\${ch}`;
    else out += ch;
  }
  return out;
}

/** Cuts text to fit a width (Helvetica is about 0.5 em per letter), ending with "..." when shortened. */
export function fit(s: string, widthPt: number, size: number): string {
  const max = Math.max(4, Math.floor(widthPt / (size * 0.5)));
  return s.length <= max ? s : `${s.slice(0, max - 3)}...`;
}

interface Page { title: string; cells: PdfItem[] }

/** Splits sections into pages of COLS x ROWS sheets. A section always starts on a new page; an empty one still gets a page. */
export function paginate(sections: PdfSection[]): Page[] {
  const per = COLS * ROWS;
  const pages: Page[] = [];
  for (const s of sections) {
    if (s.items.length === 0) { pages.push({ title: `${s.title} (no sheets)`, cells: [] }); continue; }
    const n = Math.ceil(s.items.length / per);
    for (let p = 0; p < n; p++) pages.push({ title: n > 1 && per > 1 ? `${s.title} (page ${p + 1} of ${n})` : s.title, cells: s.items.slice(p * per, (p + 1) * per) });
  }
  return pages;
}

const num = (n: number) => (Math.round(n * 100) / 100).toString();

/** Builds the PDF file. `heading` is printed small at the top of every page. */
export function buildPdf(sections: PdfSection[], heading: string): Uint8Array {
  const pages = paginate(sections);
  if (pages.length === 0) pages.push({ title: 'No sheets', cells: [] });
  /** Every string here is ASCII or already cut down to Latin-1 by pdfText, so one byte per character. */
  const enc = { encode: (t: string) => Uint8Array.from(t, c => c.charCodeAt(0) & 255) };
  const objects: Uint8Array[] = [];
  const add = (body: string | Uint8Array[]): number => {
    objects.push(typeof body === 'string' ? enc.encode(body) : concat(body));
    return objects.length; // object numbers start at 1
  };
  // Object 1 is the page tree and 2 the font; both are filled in at the end / up front.
  objects.push(new Uint8Array()); // 1: pages (replaced later)
  const fontRef = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const boldRef = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  const cellW = (PAGE_W - 2 * MARGIN) / COLS;
  const gridTop = PAGE_H - MARGIN - HEADER;
  const cellH = (gridTop - MARGIN - FOOTER) / ROWS;
  const imageBox = { w: cellW - 10, h: cellH - CAPTION - 8 };

  const pageRefs: number[] = [];
  pages.forEach((page, pi) => {
    const xobjects: string[] = [];
    let ops = `BT /F2 15 Tf ${MARGIN} ${PAGE_H - MARGIN - 14} Td (${pdfText(fit(page.title, PAGE_W - 2 * MARGIN, 15))}) Tj ET\n`;
    ops += `BT /F1 8 Tf ${MARGIN} ${PAGE_H - MARGIN - 28} Td (${pdfText(fit(heading, PAGE_W - 2 * MARGIN, 8))}) Tj ET\n`;
    ops += `0.8 G ${MARGIN} ${PAGE_H - MARGIN - 36} m ${PAGE_W - MARGIN} ${PAGE_H - MARGIN - 36} l S 0 G\n`;
    page.cells.forEach((item, ci) => {
      const col = ci % COLS;
      const row = Math.floor(ci / COLS);
      const x0 = MARGIN + col * cellW;
      const yTop = gridTop - row * cellH;
      const scale = Math.min(imageBox.w / item.width, imageBox.h / item.height);
      const w = item.width * scale;
      const h = item.height * scale;
      const name = `Im${ci}`;
      const ref = add([
        enc.encode(`<< /Type /XObject /Subtype /Image /Width ${item.width} /Height ${item.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${item.jpeg.length} >>\nstream\n`),
        item.jpeg,
        enc.encode('\nendstream'),
      ]);
      xobjects.push(`/${name} ${ref} 0 R`);
      const ix = x0 + (cellW - w) / 2;
      const iy = yTop - 4 - h;
      ops += `q ${num(w)} 0 0 ${num(h)} ${num(ix)} ${num(iy)} cm /${name} Do Q\n`;
      ops += `0.75 G ${num(ix)} ${num(iy)} ${num(w)} ${num(h)} re S 0 G\n`;
      item.caption.split('\n').slice(0, 2).forEach((line, li) => {
        ops += `BT /F1 ${CAP_SIZE} Tf ${num(x0 + 5)} ${num(iy - 14 - li * 13)} Td (${pdfText(fit(line, cellW - 10, CAP_SIZE))}) Tj ET\n`;
      });
    });
    ops += `BT /F1 8 Tf ${PAGE_W - MARGIN - 60} ${MARGIN - 6} Td (Page ${pi + 1} of ${pages.length}) Tj ET\n`;
    const content = add(`<< /Length ${enc.encode(ops).length} >>\nstream\n${ops}endstream`);
    const pageRef = add(`<< /Type /Page /Parent 1 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${fontRef} 0 R /F2 ${boldRef} 0 R >> /XObject << ${xobjects.join(' ')} >> >> /Contents ${content} 0 R >>`);
    pageRefs.push(pageRef);
  });
  objects[0] = enc.encode(`<< /Type /Pages /Kids [${pageRefs.map(r => `${r} 0 R`).join(' ')}] /Count ${pageRefs.length} >>`);
  const catalog = add('<< /Type /Catalog /Pages 1 0 R >>');

  const parts: Uint8Array[] = [enc.encode('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')];
  const offsets: number[] = [];
  let pos = parts[0].length;
  objects.forEach((body, i) => {
    offsets.push(pos);
    const head = enc.encode(`${i + 1} 0 obj\n`);
    const tail = enc.encode('\nendobj\n');
    parts.push(head, body, tail);
    pos += head.length + body.length + tail.length;
  });
  const xref = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`, ...offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`)].join('');
  parts.push(enc.encode(`${xref}trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${pos}\n%%EOF\n`));
  return concat(parts);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export type Selection = { kind: 'track'; trackId: string } | { kind: 'skill'; skill: string } | { kind: 'all' };

/** What each download covers: sheets in the ladder's own order, labelled with where they sit. The sheets of a download as groups of sheet ids with a title and a caption per sheet. */
export function selectSheets(model: LadderModel, sel: Selection): { title: string; entries: { id: string; caption: string }[] }[] {
  const cap = (trackName: string, i: number, skill: string) => `${trackName} #${i + 1}${skill ? `\n${skill}` : ''}`;
  if (sel.kind === 'track') {
    const t = model.tracks.find(x => x.id === sel.trackId);
    return t ? [{ title: `Track: ${t.name}`, entries: t.order.map((id, i) => ({ id, caption: cap(t.name, i, model.sheets[id]?.skill ?? '') })) }] : [];
  }
  if (sel.kind === 'skill') {
    const entries = model.tracks.flatMap(t => t.order.map((id, i) => ({ id, caption: cap(t.name, i, ''), skill: model.sheets[id]?.skill ?? '' }))).filter(e => e.skill === sel.skill);
    return [{ title: sel.skill ? `Skill: ${sel.skill}` : 'Sheets with no skill tag', entries }];
  }
  return model.tracks.map(t => ({ title: `Track: ${t.name}`, entries: t.order.map((id, i) => ({ id, caption: cap(t.name, i, model.sheets[id]?.skill ?? '') })) }));
}

/** Every skill in use, sorted; "" (no tag) is left out here and offered separately when there are untagged sheets. */
export function skillsInUse(model: LadderModel): string[] {
  return [...new Set(Object.values(model.sheets).map(s => s.skill).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

export function dataUriBytes(uri: string): Uint8Array {
  const bin = atob(uri.slice(uri.indexOf(',') + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** A file-name-safe version of a title. */
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'ladder';

/** A sheet picture as JPEG bytes. Pictures are normally JPEG already; a PNG or WebP is redrawn as JPEG in the browser. */
async function toItem(uri: string, caption: string): Promise<PdfItem | null> {
  let jpeg = dataUriBytes(uri);
  let size = jpegSize(jpeg);
  if (!size) {
    const img = new Image();
    img.src = uri;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    jpeg = dataUriBytes(canvas.toDataURL('image/jpeg', 0.85));
    size = jpegSize(jpeg);
  }
  return size && size.width > 0 && size.height > 0 ? { jpeg, ...size, caption } : null;
}

/** Makes the PDF for a selection and hands it to the browser as a download. Returns the file name and how many sheets it holds. */
export async function downloadPdf(model: LadderModel, images: Record<string, { image: string }>, sel: Selection): Promise<{ file: string; sheets: number }> {
  const groups = selectSheets(model, sel);
  const sections: PdfSection[] = [];
  for (const g of groups) {
    const items: PdfItem[] = [];
    for (const e of g.entries) {
      const uri = images[e.id]?.image;
      const item = uri ? await toItem(uri, e.caption) : null;
      if (item) items.push(item);
    }
    sections.push({ title: g.title, items });
  }
  const label = sel.kind === 'track' ? groups[0]?.title.replace(/^Track: /, '') ?? 'track' : sel.kind === 'skill' ? sel.skill || 'untagged' : 'all-tracks';
  const file = `FLN-ladder-${sel.kind === 'all' ? 'all-tracks' : `${sel.kind}-${slug(label)}`}.pdf`;
  const bytes = buildPdf(sections, `FLN worksheet ladder · ${new Date().toISOString().slice(0, 10)}`);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = file;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { file, sheets: sections.reduce((n, s) => n + s.items.length, 0) };
}
