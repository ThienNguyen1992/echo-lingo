import { deflateRawSync } from 'node:zlib';

export interface ZipEntrySpec {
  name: string;
  data: Buffer;
  fakeUncompressedSize?: number;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i] ?? 0;
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZipBuffer(entries: readonly ZipEntrySpec[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const { name, data, fakeUncompressedSize } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const compressed = deflateRawSync(data);
    const crc = crc32(data);
    const uncompSize = fakeUncompressedSize ?? data.length;

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(uncompSize, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(uncompSize, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    locals.push(local, compressed);
    centrals.push(central);
    offset += local.length + compressed.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

export function minimalDocxXml(bodyInnerXml: string): Buffer {
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    `<w:body>${bodyInnerXml}</w:body></w:document>`;
  return Buffer.from(xml, 'utf8');
}

export function buildPdfBuffer(pageTexts: readonly string[]): Buffer {
  const fontObjNum = 3;
  let nextNum = 4;
  const pages = pageTexts.map((line) => ({
    pageNum: nextNum++,
    contentNum: nextNum++,
    stream: `BT /F1 12 Tf 72 720 Td (${line}) Tj ET`,
  }));
  const chunks = ['%PDF-1.4\n'];
  let byteLen = Buffer.byteLength(chunks[0] ?? '', 'latin1');
  const offsets: number[] = [];
  const addObj = (num: number, body: string) => {
    offsets[num] = byteLen;
    const raw = `${num} 0 obj\n${body}\nendobj\n`;
    chunks.push(raw);
    byteLen += Buffer.byteLength(raw, 'latin1');
  };
  addObj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  addObj(
    2,
    `<< /Type /Pages /Kids [${pages.map((p) => `${p.pageNum} 0 R`).join(' ')}] /Count ${pages.length} >>`,
  );
  addObj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  for (const p of pages) {
    addObj(
      p.pageNum,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObjNum} 0 R >> >> /Contents ${p.contentNum} 0 R >>`,
    );
    addObj(
      p.contentNum,
      `<< /Length ${Buffer.byteLength(p.stream, 'latin1')} >>\nstream\n${p.stream}\nendstream`,
    );
  }
  const xrefOffset = byteLen;
  let xref = `xref\n0 ${nextNum}\n0000000000 65535 f \n`;
  for (let i = 1; i < nextNum; i += 1) {
    xref += `${String(offsets[i] ?? 0).padStart(10, '0')} 00000 n \n`;
  }
  return Buffer.from(
    `${chunks.join('')}${xref}trailer\n<< /Size ${nextNum} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
    'latin1',
  );
}
