/**
 * Pure formatting and parsing utilities for the Hexadecimal Binary Viewer.
 */

export const BYTES_PER_ROW = 16;

export function formatHexOffset(offset: number, width = 8): string {
  const safe = Math.max(0, Math.floor(offset));
  return safe.toString(16).toUpperCase().padStart(width, "0");
}

export function formatHexByte(byte: number): string {
  return (byte & 0xff).toString(16).toUpperCase().padStart(2, "0");
}

export function toPrintableAscii(byte: number): string {
  return byte >= 0x20 && byte <= 0x7e ? String.fromCharCode(byte) : ".";
}

/**
 * Parses an offset string (supports `0x...` hexadecimal or plain decimal).
 */
export function parseOffsetInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^0x[0-9a-fA-F]+$/i.test(trimmed)) {
    const val = Number.parseInt(trimmed.slice(2), 16);
    return Number.isSafeInteger(val) && val >= 0 ? val : null;
  }
  if (/^\d+$/.test(trimmed)) {
    const val = Number.parseInt(trimmed, 10);
    return Number.isSafeInteger(val) && val >= 0 ? val : null;
  }
  return null;
}

/**
 * Parses a hexadecimal byte sequence like "89 50 4E 47" or "89504e47".
 * Returns null if the input is not valid hex bytes.
 */
export function parseHexSearchQuery(raw: string): number[] | null {
  const cleaned = raw.replace(/0x/gi, "").replace(/[\s,:-]+/g, "");
  if (!cleaned || cleaned.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(cleaned)) {
    return null;
  }
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i += 2) {
    bytes.push(Number.parseInt(cleaned.slice(i, i + 2), 16));
  }
  return bytes;
}

export function encodeTextSearchQuery(raw: string): number[] {
  if (!raw) return [];
  return Array.from(new TextEncoder().encode(raw));
}

export function formatSelectionAsHex(bytes: number[]): string {
  return bytes.map(formatHexByte).join(" ");
}

export function formatSelectionAsAscii(bytes: number[]): string {
  return bytes.map(toPrintableAscii).join("");
}

export function formatBinaryByte(byte: number): string {
  return (byte & 0xff).toString(2).padStart(8, "0");
}

export interface ByteInspection {
  uint8: number;
  int8: number;
  uint16LE: number | null;
  int16LE: number | null;
  uint32LE: number | null;
  int32LE: number | null;
  float32LE: string | null;
  binary: string;
  ascii: string;
}

/**
 * Decodes up to 4 bytes starting at a selected offset into standard integer/float/binary representations (Little Endian).
 */
export function inspectBytesAtOffset(bytes: number[]): ByteInspection | null {
  if (bytes.length === 0) return null;
  const b0 = bytes[0] & 0xff;
  const buf = new Uint8Array(Math.min(4, bytes.length));
  for (let i = 0; i < buf.length; i++) {
    buf[i] = bytes[i] & 0xff;
  }
  const view = new DataView(buf.buffer);

  const uint8 = view.getUint8(0);
  const int8 = view.getInt8(0);
  const uint16LE = buf.length >= 2 ? view.getUint16(0, true) : null;
  const int16LE = buf.length >= 2 ? view.getInt16(0, true) : null;
  const uint32LE = buf.length >= 4 ? view.getUint32(0, true) : null;
  const int32LE = buf.length >= 4 ? view.getInt32(0, true) : null;
  let float32LE: string | null = null;
  if (buf.length >= 4) {
    const f = view.getFloat32(0, true);
    float32LE = Number.isFinite(f) ? f.toPrecision(6).replace(/\.?0+$/, "") : String(f);
  }

  return {
    uint8,
    int8,
    uint16LE,
    int16LE,
    uint32LE,
    int32LE,
    float32LE,
    binary: formatBinaryByte(b0),
    ascii: toPrintableAscii(b0),
  };
}
