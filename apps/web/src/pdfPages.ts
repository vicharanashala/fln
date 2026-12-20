/** Turns each page of a PDF into a small JPEG, so a PDF of worksheets becomes one sheet per page. The PDF reader loads only when a PDF is chosen. */
export interface PdfPage { page: number; total: number; image: string }

export const isPdf = (file: File): boolean => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

/** Largest PDF accepted, so a huge file cannot freeze the browser tab. */
export const MAX_PDF_BYTES = 60 * 1024 * 1024;

export async function* pdfPages(file: File, width = 260): AsyncGenerator<PdfPage> {
  if (file.size > MAX_PDF_BYTES) throw new Error(`${file.name} is larger than 60 MB. Split it into smaller PDFs.`);
  const pdfjs = await import('pdfjs-dist');
  const { default: PdfWorker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?worker');
  // One worker for the page; bundled by Vite into a plain .js file, so the server needs no special file type.
  pdfjs.GlobalWorkerOptions.workerPort ??= new PdfWorker();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: width / base.width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      page.cleanup();
      yield { page: n, total: doc.numPages, image: canvas.toDataURL('image/jpeg', 0.65) };
    }
  } finally {
    await task.destroy();
  }
}
