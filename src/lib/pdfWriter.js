/**
 * pdfWriter — a minimal PDF file made of full-page JPEG images.
 * --------------------------------------------------------------------------
 * Enough to export notebook pages as a real .pdf without a library: one page
 * per image, the image (DCTDecode, i.e. the JPEG bytes as they are) filling
 * the page. Page sizes are in PDF points (1/72 inch).
 *
 *   jpegPagesToPdf([{ jpeg: Uint8Array, pxW, pxH, ptW, ptH }]) → Blob
 */

const encoder = new TextEncoder();

export function jpegPagesToPdf(pages) {
  const chunks = [];
  const offsets = [];  // byte offset of each object, by object number - 1
  let length = 0;
  const write = part => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (num, body) => {
    offsets[num - 1] = length;
    write(`${num} 0 obj\n`);
    body();
    write('\nendobj\n');
  };

  // Objects: 1 catalog, 2 page tree, then per page: page, contents, image.
  const pageNum = i => 3 + i * 3;
  write('%PDF-1.4\n%âãÏÓ\n');
  object(1, () => write('<< /Type /Catalog /Pages 2 0 R >>'));
  object(2, () => write(`<< /Type /Pages /Kids [${pages.map((_, i) => `${pageNum(i)} 0 R`).join(' ')}] /Count ${pages.length} >>`));
  pages.forEach((p, i) => {
    const n = pageNum(i);
    const w = p.ptW.toFixed(2), h = p.ptH.toFixed(2);
    object(n, () => write(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] `
      + `/Resources << /XObject << /Im0 ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`));
    const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    object(n + 1, () => write(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    object(n + 2, () => {
      write(`<< /Type /XObject /Subtype /Image /Width ${p.pxW} /Height ${p.pxH} /ColorSpace /DeviceRGB `
        + `/BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      write(p.jpeg);
      write('\nendstream');
    });
  });

  // Cross-reference table: every entry is exactly 20 bytes.
  const xref = length;
  const count = offsets.length + 1;
  write(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (const off of offsets) write(`${String(off).padStart(10, '0')} 00000 n \n`);
  write(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: 'application/pdf' });
}
