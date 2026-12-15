import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream, type PDFPage } from 'pdf-lib';

/** The decoded drawing operators of one page. */
function operators(doc: PDFDocument, page: PDFPage): string {
  const contents = page.node.Contents();
  const refs = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
  return refs.map(ref => {
    const stream = doc.context.lookup(ref);
    return stream instanceof PDFRawStream ? Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1') : '';
  }).join('\n');
}

export interface PdfPageInfo {
  /** Every string drawn in a standard font, with its position and size. Embedded fonts are skipped: they hold glyph ids. */
  texts: { text: string; x: number; y: number; size: number }[];
  ops: string;
}

export async function readPdf(bytes: Uint8Array): Promise<PdfPageInfo[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map(page => {
    // pdf-lib gives resources random names, which would make equal pages look different.
    const ops = operators(doc, page).replace(/\/([A-Za-z]+)-\d+/g, '/$1')
      // Floating-point noise far below what a printer can show is not a change.
      .replace(/-?\d+\.\d+/g, n => String(Math.round(Number(n) * 100) / 100));
    const texts: PdfPageInfo['texts'] = [];
    for (const m of ops.matchAll(/BT([\s\S]*?)ET/g)) {
      const font = /\/(\S+)\s+([\d.]+)\s+Tf/.exec(m[1]);
      const pos = /([-\d.]+)\s+([-\d.]+)\s+Tm/.exec(m[1]);
      const hex = /<([0-9A-Fa-f]*)>\s*Tj/.exec(m[1]);
      if (!font || !pos || !hex || !font[1].startsWith('Helvetica')) continue;
      texts.push({ text: Buffer.from(hex[1], 'hex').toString('latin1'), x: Math.round(Number(pos[1])), y: Math.round(Number(pos[2])), size: Number(font[2]) });
    }
    return { texts, ops };
  });
}
