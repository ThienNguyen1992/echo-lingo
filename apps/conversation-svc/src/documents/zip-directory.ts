const LOCAL_HEADER_SIG = 0x04034b50;
const EMPTY_EOCD_SIG = 0x06054b50;
const CENTRAL_DIR_SIG = 0x02014b50;
const ZIP64_SENTINEL_16 = 0xffff;
const ZIP64_SENTINEL_32 = 0xffffffff;
const EOCD_MIN_BYTES = 22;
const CENTRAL_HEADER_BYTES = 46;
const MAX_ZIP_COMMENT_BYTES = 65_535;

export interface ZipDirectoryEntry {
  name: string;
  compressedSize: number;
  uncompressedSize: number;
}

export interface ZipDirectory {
  entries: ZipDirectoryEntry[];
  totalUncompressedBytes: number;
}

/** True when `buffer` opens with a standard ZIP local-file or empty-archive signature. */
export function isZipHeader(buffer: Buffer): boolean {
  if (buffer.length < 4) return false;
  const sig = buffer.readUInt32LE(0);
  return sig === LOCAL_HEADER_SIG || sig === EMPTY_EOCD_SIG;
}

function findEocdOffset(buffer: Buffer): number {
  if (buffer.length < EOCD_MIN_BYTES) return -1;
  const earliest = Math.max(0, buffer.length - EOCD_MIN_BYTES - MAX_ZIP_COMMENT_BYTES);
  for (let i = buffer.length - EOCD_MIN_BYTES; i >= earliest; i -= 1) {
    if (buffer.readUInt32LE(i) === EMPTY_EOCD_SIG) return i;
  }
  return -1;
}

function readEntry(
  buffer: Buffer,
  offset: number,
  cdEnd: number,
): {
  entry: ZipDirectoryEntry;
  nextOffset: number;
} | null {
  if (offset + CENTRAL_HEADER_BYTES > cdEnd) return null;
  if (buffer.readUInt32LE(offset) !== CENTRAL_DIR_SIG) return null;
  const compressedSize = buffer.readUInt32LE(offset + 20);
  const uncompressedSize = buffer.readUInt32LE(offset + 24);
  if (uncompressedSize === ZIP64_SENTINEL_32) return null;
  const nameLen = buffer.readUInt16LE(offset + 28);
  const extraLen = buffer.readUInt16LE(offset + 30);
  const commentLen = buffer.readUInt16LE(offset + 32);
  const nextOffset = offset + CENTRAL_HEADER_BYTES + nameLen + extraLen + commentLen;
  if (nextOffset > cdEnd) return null;
  const name = buffer.toString(
    'utf8',
    offset + CENTRAL_HEADER_BYTES,
    offset + CENTRAL_HEADER_BYTES + nameLen,
  );
  return { entry: { name, compressedSize, uncompressedSize }, nextOffset };
}

function hasZip64Sentinel(totalEntries: number, cdSize: number, cdOffset: number): boolean {
  return (
    totalEntries === ZIP64_SENTINEL_16 ||
    cdSize === ZIP64_SENTINEL_32 ||
    cdOffset === ZIP64_SENTINEL_32
  );
}

/**
 * Inspects a ZIP archive's Central Directory without inflating any compressed entry.
 * Returns `null` when the directory is missing, truncated, corrupt, or uses ZIP64 sentinels.
 */
export function readZipDirectory(buffer: Buffer): ZipDirectory | null {
  const eocdOffset = findEocdOffset(buffer);
  if (eocdOffset < 0) return null;
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (hasZip64Sentinel(totalEntries, cdSize, cdOffset)) return null;
  const cdEnd = cdOffset + cdSize;
  if (cdEnd > eocdOffset) return null;

  const entries: ZipDirectoryEntry[] = [];
  let totalUncompressedBytes = 0;
  let cursor = cdOffset;
  while (cursor < cdEnd && entries.length < totalEntries) {
    const parsed = readEntry(buffer, cursor, cdEnd);
    if (!parsed) return null;
    entries.push(parsed.entry);
    totalUncompressedBytes += parsed.entry.uncompressedSize;
    cursor = parsed.nextOffset;
  }
  return entries.length === totalEntries ? { entries, totalUncompressedBytes } : null;
}
