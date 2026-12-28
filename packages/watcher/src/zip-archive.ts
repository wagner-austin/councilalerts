import { inflateRawSync } from "node:zlib";

const EOCD_SIGNATURE = 0x06054b50;

const CENTRAL_SIGNATURE = 0x02014b50;

const LOCAL_SIGNATURE = 0x04034b50;

const EOCD_LENGTH = 22;

const EOCD_MAX_COMMENT = 0xffff;

const CENTRAL_LENGTH = 46;

const LOCAL_LENGTH = 30;

const ZIP64_MARKER = 0xffffffff;

const FLAG_ENCRYPTED = 0x1;

const METHOD_STORED = 0;

const METHOD_DEFLATED = 8;

function endOfDirectoryOffset(view: DataView): number {
  const earliest = Math.max(0, view.byteLength - EOCD_LENGTH - EOCD_MAX_COMMENT);
  for (let at = view.byteLength - EOCD_LENGTH; at >= earliest; at -= 1) {
    if (view.getUint32(at, true) === EOCD_SIGNATURE) {
      return at;
    }
  }
  throw new Error(
    `ZIP_ARCHIVE_NO_DIRECTORY: no end-of-central-directory record in the last ` +
      `${String(view.byteLength - earliest)} of ${String(view.byteLength)} bytes`,
  );
}

function readEntry(
  bytes: Uint8Array,
  view: DataView,
  name: string,
  localOffset: number,
  method: number,
  compressedSize: number,
  size: number,
): Uint8Array {
  if (localOffset + LOCAL_LENGTH > bytes.length) {
    throw new Error(`ZIP_ARCHIVE_TRUNCATED: ${name}'s local header at ${String(localOffset)} runs past the archive`);
  }
  if (view.getUint32(localOffset, true) !== LOCAL_SIGNATURE) {
    throw new Error(`ZIP_ARCHIVE_BAD_ENTRY: ${name}'s local header at ${String(localOffset)} has no signature`);
  }
  const dataStart = localOffset + LOCAL_LENGTH + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
  const dataEnd = dataStart + compressedSize;
  if (dataEnd > bytes.length) {
    throw new Error(`ZIP_ARCHIVE_TRUNCATED: ${name}'s ${String(compressedSize)} bytes run past the archive`);
  }
  const stored = bytes.subarray(dataStart, dataEnd);
  const data = method === METHOD_STORED ? stored : new Uint8Array(inflateRawSync(stored));
  if (data.length !== size) {
    throw new Error(
      `ZIP_ARCHIVE_SIZE_MISMATCH: ${name} reads ${String(data.length)} bytes; the directory says ${String(size)}`,
    );
  }
  return data;
}

export function readZipArchive(bytes: Uint8Array): ReadonlyMap<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < EOCD_LENGTH) {
    throw new Error(`ZIP_ARCHIVE_NO_DIRECTORY: ${String(bytes.length)} bytes cannot hold an end-of-central-directory record`);
  }
  const end = endOfDirectoryOffset(view);
  const count = view.getUint16(end + 10, true);
  const directoryOffset = view.getUint32(end + 16, true);
  const decoder = new TextDecoder("utf-8");
  const entries = new Map<string, Uint8Array>();
  let at = directoryOffset;
  for (let index = 0; index < count; index += 1) {
    if (at + CENTRAL_LENGTH > bytes.length) {
      throw new Error(`ZIP_ARCHIVE_TRUNCATED: directory entry ${String(index)} of ${String(count)} runs past the archive`);
    }
    if (view.getUint32(at, true) !== CENTRAL_SIGNATURE) {
      throw new Error(`ZIP_ARCHIVE_BAD_ENTRY: directory entry ${String(index)} at ${String(at)} has no signature`);
    }
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const compressedSize = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const localOffset = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.subarray(at + CENTRAL_LENGTH, at + CENTRAL_LENGTH + nameLength));
    if ((flags & FLAG_ENCRYPTED) !== 0) {
      throw new Error(`ZIP_ARCHIVE_UNSUPPORTED: ${name} is encrypted`);
    }
    if (compressedSize === ZIP64_MARKER || size === ZIP64_MARKER || localOffset === ZIP64_MARKER) {
      throw new Error(`ZIP_ARCHIVE_UNSUPPORTED: ${name} keeps its sizes in a ZIP64 extra field`);
    }
    if (method !== METHOD_STORED && method !== METHOD_DEFLATED) {
      throw new Error(`ZIP_ARCHIVE_UNSUPPORTED: ${name} is compressed by method ${String(method)}, not stored (0) or deflated (8)`);
    }
    entries.set(name, readEntry(bytes, view, name, localOffset, method, compressedSize, size));
    at += CENTRAL_LENGTH + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return entries;
}
