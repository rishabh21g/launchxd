// pdf.mjs: JPEG pictures as the pages of one PDF, nothing else in it. LinkedIn shows such a document as a carousel.

/** `pages`: [{ jpeg: Buffer, width, height }], the size in pixels. `points`: how wide a page is; its height follows. */
export function pdfOf(pages, { title = '', points = 1080 } = {}) {
  if (!pages.length) throw new Error('A PDF needs at least one page.');
  const parts = [];
  const starts = [];
  let size = 0;
  const add = (x) => {
    const b = Buffer.isBuffer(x) ? x : Buffer.from(x, 'latin1');
    parts.push(b);
    size += b.length;
  };
  const object = (n, dict, stream) => {
    starts[n] = size;
    add(`${n} 0 obj\n${dict}\n`);
    if (stream) {
      add('stream\n');
      add(stream);
      add('\nendstream\n');
    }
    add('endobj\n');
  };
  // 1 catalogue, 2 pages, 3 info, then page, drawing and picture for each
  const at = (i) => 4 + i * 3;
  add('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${at(i)} 0 R`).join(' ')}] >>`);
  // UTF-16, so that a title in any language is right
  object(3, `<< /Title <feff${Buffer.from(title, 'utf16le').swap16().toString('hex')}> /Producer (LaunchXd) >>`);
  pages.forEach(({ jpeg, width, height }, i) => {
    const [w, h] = [points, Math.round((points * height * 100) / width) / 100];
    const draw = Buffer.from(`q ${w} 0 0 ${h} 0 0 cm /P Do Q`);
    object(at(i), `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /P ${at(i) + 2} 0 R >> >> /Contents ${at(i) + 1} 0 R >>`);
    object(at(i) + 1, `<< /Length ${draw.length} >>`, draw);
    object(at(i) + 2, `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  });
  const table = size;
  const total = at(pages.length);
  add(`xref\n0 ${total}\n0000000000 65535 f \n${starts.slice(1).map((s) => `${String(s).padStart(10, '0')} 00000 n \n`).join('')}`);
  add(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  return Buffer.concat(parts);
}
