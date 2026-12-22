/**
 * Matribox II stored slots. Protocol and standard file layout adapted from
 * phellipeandrade/matribox-ii-mcp-server (MIT, see THIRD_PARTY_NOTICES.md).
 * These are direct reads. Selecting a slot is a separate MIDI action.
 */
import { expand, collapse } from './frame.ts';
import { QME100_BANKS, QME100_SLOTS } from './qme100.ts';
import type { MidiPort } from './link.ts';

const PREFIX = [0xf0, 0x21, 0x25, 0x7e, 0x47, 0x50, 0x2d, 0x32];
const SIZE = 1200;
const PAGE = 185;
export const QME100_COUNT = QME100_BANKS * QME100_SLOTS.length;
export const QME100_BLOCKS = ['FX1', 'FX2', 'AMP', 'SND', 'RTN', 'NR', 'CAB', 'EQ', 'MOD', 'DLY', 'RVB', 'VOL'] as const;

function checkSlot(slot: number) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= QME100_COUNT) throw new RangeError('QME-100 slot outside 01A–66C');
}

export function qmeLabel(slot: number) {
  checkSlot(slot);
  return String(Math.floor(slot / 3) + 1).padStart(2, '0') + QME100_SLOTS[slot % 3];
}

export function qmeReadRequest(slot: number): Uint8Array {
  checkSlot(slot);
  const request = [0, 0, 4, 0, 1, 0, slot, 0, 1, 0, 4, 0, slot, 0, slot, 0];
  return Uint8Array.of(...PREFIX, 0x11, request.length, 0, 0, 0, ...expand(request), 0xf7);
}

export function parseQmePreset(bytes: Uint8Array) {
  if (bytes.length !== SIZE) throw new Error('Invalid QME-100 size');
  const view = new DataView(bytes.buffer, bytes.byteOffset, SIZE);
  const u16 = (at: number) => view.getUint16(at, true);
  const slot = u16(6);
  checkSlot(slot);
  if (u16(12) !== slot || u16(104) !== slot) throw new Error('Inconsistent slot numbers');
  const order = Array.from(bytes.subarray(108, 120));
  if (new Set(order).size !== 12 || order.some((i) => i >= 12)) throw new Error('Invalid effect order');
  const chain = order.map((index) => {
    const offset = 120 + index * 72;
    const flag = bytes[offset + 5]!;
    if (u16(offset) !== 20 || u16(offset + 2) !== 68 || bytes[offset + 4] !== index || flag > 1 || u16(offset + 6) !== 15) {
      throw new Error('Invalid effect block');
    }
    // Some imported CAB blocks contain opaque words (including NaN bit patterns).
    // Keep the original bytes intact for export. Never turn them into control values.
    const parameters = Array.from({ length: 15 }, (_, i) => {
      const value = view.getFloat32(offset + 12 + i * 4, true);
      return Number.isFinite(value) ? value : null;
    });
    return { id: QME100_BLOCKS[index]!, enabled: flag === 1, algorithm: view.getUint32(offset + 8, true), parameters };
  });
  const name = new TextDecoder().decode(bytes.subarray(28, 44)).split('\0')[0]!.trim();
  return { slot, name, chain, bytes };
}

export type QmePreset = ReturnType<typeof parseQmePreset>;

/** Web MIDI delivers complete SysEx frames. Only accept the seven pages for a stored preset. */
export function qmePages(slot: number) {
  checkSlot(slot);
  const data = new Uint8Array(SIZE);
  const seen = new Set<number>();
  return (frame: Uint8Array): QmePreset | null => {
    if (!PREFIX.every((n, i) => frame[i] === n) || frame[8] !== 0x12 || frame[9]! + 128 * frame[10]! !== SIZE) return null;
    const offset = frame[11]! + 128 * frame[12]!;
    const length = Math.min(PAGE, SIZE - offset);
    if (frame[11]! > 127 || offset % PAGE !== 0 || length <= 0 || frame.length !== 14 + length * 2 || frame.at(-1) !== 0xf7 || seen.has(offset)) {
      throw new Error('Invalid or duplicate QME-100 page');
    }
    data.set(collapse(frame.subarray(13, -1)), offset);
    seen.add(offset);
    if (seen.size < Math.ceil(SIZE / PAGE)) return null;
    const preset = parseQmePreset(data);
    if (preset.slot !== slot) throw new Error('Unexpected preset slot');
    return preset;
  };
}

/** One listener owns the port. A scan never overlaps two requests, even on cancellation. */
export function qmeReader(port: MidiPort, onChannel: (bytes: Uint8Array) => void) {
  let closed = false;
  let pending: { receive: (bytes: Uint8Array) => void; cancel: () => void } | null = null;
  port.listen((bytes) => {
    if (bytes[0]! < 0xf0) onChannel(bytes);
    else pending?.receive(bytes);
  });
  return {
    read(slot: number): Promise<QmePreset> {
      return new Promise((resolve, reject) => {
        if (closed || pending) throw new Error('QME-100 unavailable');
        const accept = qmePages(slot);
        function finish(preset?: QmePreset, error?: unknown) {
          clearTimeout(timeout);
          pending = null;
          if (preset) resolve(preset);
          else reject(error);
        }
        const timeout = setTimeout(() => finish(undefined, new Error('QME-100 timeout')), 2000);
        pending = {
          cancel: () => finish(undefined, new Error('QME-100 disconnected')),
          receive(frame) {
            try {
              const preset = accept(frame);
              if (preset) finish(preset);
            } catch (error) {
              finish(undefined, error);
            }
          },
        };
        try {
          port.send(qmeReadRequest(slot));
        } catch (error) {
          finish(undefined, error);
        }
      });
    },
    close() {
      closed = true;
      pending?.cancel();
      port.listen(null);
    },
  };
}

// The standard single-preset container covers the parameter section with CRC-32.
function checksum(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

export function qmePrst(preset: QmePreset) {
  const file = new Uint8Array(1259);
  const fields = new DataView(file.buffer);
  const text = new TextEncoder();
  file.set(text.encode('CUSTOM_FLAGTSRP'));
  file[22] = 3;
  file.set(text.encode('2-PG'), 27);
  file.set([1, 1], 32);
  fields.setUint32(43, 55, true);
  fields.setUint32(47, 1196, true);
  file.set(text.encode('MRAP'), 51);
  file.set(preset.bytes.subarray(8), 55);
  fields.setUint32(1247, checksum(file.subarray(55, 1247)));
  fields.setUint32(1251, 1251, true);
  fields.setUint32(
    1255,
    file.subarray(0, 1255).reduce((sum, b) => sum + b, 0),
  );
  return file;
}
