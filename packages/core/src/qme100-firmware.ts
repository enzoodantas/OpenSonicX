/** QME-100 only. The Pro's firmware container and update sequence are different. */
import { crc16Modbus } from './clo/codec.ts';
import { parseQmePreset, QME100_COUNT, qmeLabel, qmePrst, type QmePreset } from './qme100-preset.ts';

export const QME130_SIZE = 5_447_156;
export const QME130_SHA256 = 'da4c40a48673c5c4e6ec37717f9cb78d0dc7c461eb5c47757d0a5f89398e5561';
const layout = [
  { id: 0, label: 'MCU', address: 0x20000, size: 3264516 },
  { id: 1, label: 'IR', address: 0x700000, size: 258048 },
  { id: 2, label: 'Presets', address: 0x4e0000, size: 131072 },
  { id: 16, label: 'DSP', address: 0x500000, size: 1793400 },
] as const;

export type QmeSection = { id: number; label: string; address: number; size: number; offset: number; crc: number };

// Parse offsets relative to the end of the table. The CRC fields alone are big-endian.
function readTable(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const u32 = (i: number) => view.getUint32(i, true);
  const base = 56 + 16 * layout.length;
  if (
    u32(0) !== 0x57465448 ||
    view.getUint16(6, true) !== 1 ||
    u32(8) !== bytes.length ||
    String.fromCharCode(...bytes.subarray(12, 28)) !== 'QME-100'.padEnd(16, '\0') ||
    u32(28) !== 0x00030156 ||
    view.getUint16(34, true) !== layout.length ||
    u32(36) !== bytes.length - base
  )
    throw new Error('Unexpected HTFW header');
  let offset = base;
  const sections: QmeSection[] = [];
  for (const [index, section] of layout.entries()) {
    const pos = 56 + 16 * index;
    const crc = view.getUint16(pos);
    const end = offset + section.size;
    if (view.getUint16(pos + 2) !== section.id || u32(pos + 4) !== section.address || base + u32(pos + 8) !== offset || u32(pos + 12) !== section.size || end > bytes.length)
      throw new Error('Unexpected HTFW section');
    if (crc16Modbus(bytes.subarray(offset, end)) !== crc) throw new Error('HTFW section CRC mismatch');
    sections.push({ ...section, offset, crc });
    offset = end;
  }
  if (offset !== bytes.length || view.getUint16(4) !== crc16Modbus(bytes.subarray(6))) throw new Error('HTFW checksum mismatch');
  return sections;
}

export async function verifyQmeFirmware(input: Uint8Array) {
  if (input.length !== QME130_SIZE) throw new Error('Unexpected QME-100 image size');
  // Own a snapshot across asynchronous checks, including when input is a Node Buffer.
  const bytes = Uint8Array.from(input);
  const sections = readTable(bytes);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const sha256 = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
  if (sha256 !== QME130_SHA256) throw new Error('Unknown QME-100 image');
  return { bytes, sections, sha256 };
}

/** Recreate every .prst to verify its header, CRC-32 and trailing byte sum.
 * Match the stored name, routing order and all 12 blocks to the USB snapshot.
 * Opaque housekeeping bytes outside these fields can vary between two reads.
 */
export function verifyQmeBackup(json: string, presets: readonly QmePreset[]) {
  if (presets.length !== QME100_COUNT || json.length > 512_000) throw new Error('Incomplete library or oversized backup');
  const archive = JSON.parse(json);
  if (archive?.format !== 'QME-100/prst-base64' || archive.version !== 1 || !Array.isArray(archive.presets) || archive.presets.length !== QME100_COUNT) throw new Error('Invalid QME-100 backup');
  let differences = 0;
  for (let slot = 0; slot < QME100_COUNT; slot++) {
    const entry = archive.presets[slot];
    const current = presets[slot]!;
    if (entry?.slot !== qmeLabel(slot) || current.slot !== slot || typeof entry.prst !== 'string' || entry.prst.length !== 1680) throw new Error('Invalid backup entry');
    const file = Uint8Array.from(atob(entry.prst), (c) => c.charCodeAt(0));
    if (file.length !== 1259) throw new Error('Invalid preset length');
    const bytes = new Uint8Array(1200);
    bytes[6] = slot;
    bytes.set(file.subarray(55, 1247), 8);
    const saved = parseQmePreset(bytes);
    if (saved.name !== entry.name || !qmePrst(saved).every((b, i) => file[i] === b)) throw new Error('Invalid preset file');
    if (saved.name !== current.name || bytes.subarray(108, 984).some((b, i) => current.bytes[i + 108] !== b)) differences++;
  }
  return differences;
}
