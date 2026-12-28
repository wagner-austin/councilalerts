import { deflateRawSync } from "node:zlib";

export interface ZipBuilderEntry {
  readonly name: string;
  readonly data: Uint8Array;

  readonly stored: boolean;
}

export interface BuiltZip {
  readonly bytes: Uint8Array;

  readonly localOffsets: readonly number[];

  readonly centralOffsets: readonly number[];

  readonly endOffset: number;
}

export function buildZip(entries: readonly ZipBuilderEntry[], comment: string): BuiltZip {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  const localOffsets: number[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const body = entry.stored ? Buffer.from(entry.data) : deflateRawSync(entry.data);
    const method = entry.stored ? 0 : 8;
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    localOffsets.push(offset);
    locals.push(local, body);
    centrals.push(central);
    offset += local.length + body.length;
  }
  const centralOffsets: number[] = [];
  let at = offset;
  for (const central of centrals) {
    centralOffsets.push(at);
    at += central.length;
  }
  const commentBytes = Buffer.from(comment, "utf8");
  const end = Buffer.alloc(22 + commentBytes.length);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(at - offset, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(commentBytes.length, 20);
  commentBytes.copy(end, 22);
  return {
    bytes: new Uint8Array(Buffer.concat([...locals, ...centrals, end])),
    localOffsets,
    centralOffsets,
    endOffset: at,
  };
}

export function patchField(bytes: Uint8Array, offset: number, width: 2 | 4, value: number): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (width === 2) {
    view.setUint16(offset, value, true);
  } else {
    view.setUint32(offset, value, true);
  }
  return bytes;
}
