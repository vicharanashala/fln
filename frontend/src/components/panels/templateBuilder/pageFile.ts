// Gets an uploaded page ready to be read. Photos are reduced to what the server
// makes of a PDF page (A4 at 200 DPI, JPEG quality 85; see
// ai-services/scripts/pdf_rasterize.py), so a phone photo and a PDF scan are
// read at the same quality and a long paper stays under the size limit.

export interface PageFile { name: string; isPdf: boolean; dataUrl: string; bytes: number; /** For showing the page; free it with URL.revokeObjectURL. */ url: string }

/** The long side of A4 at 200 DPI. */
const MAX_SIDE = 2339;
const IMAGES = ['image/jpeg', 'image/png', 'image/webp'];

/** Size to draw a photo at: never enlarged, long side at most MAX_SIDE. */
export function targetSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

const toDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new Error('The file could not be opened.'));
  reader.readAsDataURL(blob);
});

export async function pageFile(file: File): Promise<PageFile> {
  if (file.type === 'application/pdf') {
    return { name: file.name, isPdf: true, dataUrl: await toDataUrl(file), bytes: file.size, url: URL.createObjectURL(file) };
  }
  if (!IMAGES.includes(file.type)) throw new Error(`${file.name} cannot be used. Add photos (JPEG, PNG or WebP) or one PDF.`);
  let bitmap: ImageBitmap;
  try {
    // Phones store photos sideways with a note on how to turn them; this applies it.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(`${file.name} could not be opened as a photo.`);
  }
  const { width, height } = targetSize(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!blob) throw new Error(`${file.name} could not be prepared.`);
  return { name: file.name, isPdf: false, dataUrl: await toDataUrl(blob), bytes: blob.size, url: URL.createObjectURL(blob) };
}
