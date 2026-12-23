/**
 * Matribox II stored slots. Protocol and standard file layout adapted from
 * phellipeandrade/matribox-ii-mcp-server (MIT, see THIRD_PARTY_NOTICES.md).
 * These are direct reads. Selecting a slot is a separate MIDI action.
 */
import { parseQmeGlobals, qmeGlobalKeys, qmeGlobalRecord, type QmeGlobals } from './qme100-globals.ts';
import { expand, collapse } from './frame.ts';
import { QME100_BANKS, QME100_SLOTS, QME100_SWITCHES, qme100Message } from './qme100.ts';
import { qmeTarget } from './qme100-effects.ts';
import type { MidiPort } from './link.ts';

const PREFIX = [0xf0, 0x21, 0x25, 0x7e, 0x47, 0x50, 0x2d, 0x32];
const SIZE = 1200;
const PAGE = 185;
const NAME_OFFSET = 28;
const NAME_END = 44;
// Leave a trailing NUL as in the names read from the QME-100.
export const QME100_NAME_MAX = NAME_END - NAME_OFFSET - 1;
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
  const name = new TextDecoder().decode(bytes.subarray(NAME_OFFSET, NAME_END)).split('\0')[0]!.trim();
  return { slot, name, chain, bytes };
}

export type QmePreset = ReturnType<typeof parseQmePreset>;

/** Reassemble full editor responses. A partial system reply cannot authorize an audition. */
function recordPages<T>(size: number, parse: (data: Uint8Array) => T) {
  const data = new Uint8Array(size);
  const seen = new Set<number>();
  return (frame: Uint8Array): T | null => {
    if (!PREFIX.every((n, i) => frame[i] === n) || frame[8] !== 0x12 || frame[9]! + 128 * frame[10]! !== size) return null;
    const offset = frame[11]! + 128 * frame[12]!;
    const length = Math.min(PAGE, size - offset);
    if (frame.subarray(9, 13).some((b) => b > 127) || offset % PAGE !== 0 || length <= 0 || frame.length !== 14 + length * 2 || frame.at(-1) !== 0xf7 || seen.has(offset)) {
      throw new Error('Invalid or duplicate QME-100 page');
    }
    data.set(collapse(frame.subarray(13, -1)), offset);
    seen.add(offset);
    return seen.size < Math.ceil(size / PAGE) ? null : parse(data);
  };
}

export function qmePages(slot: number) {
  checkSlot(slot);
  return recordPages(SIZE, (data) => {
    const preset = parseQmePreset(data);
    if (preset.slot !== slot) throw new Error('Unexpected preset slot');
    return preset;
  });
}

// Request 0x1006 returns an 814-byte settings snapshot on the QME-100.
// Keep only the version from record 0x1007. Never persist the other settings.
export function qmeVersionRequest() {
  return Uint8Array.of(...PREFIX, 0x11, 4, 0, 0, 0, ...expand([6, 16, 0, 0]), 0xf7);
}

export function qmeVersionPages(onSlot?: (slot: number) => void) {
  return recordPages(814, (data) => {
    if (![7, 16, 76, 0].every((b, i) => data[i] === b) || !data[6] || data[7] !== 0) throw new Error('Unknown QME-100 version record');
    // The version field is little-endian. 1.2.1 hides this ordering, but
    // physical firmware 1.3.0 reports 00 03 01 00 in the same record.
    const slot = data[8]! + (data[9]! << 8);
    if (slot < QME100_COUNT) onSlot?.(slot);
    return [data[6], data[5], data[4]].join('.');
  });
}

type Effect = (typeof QME100_BLOCKS)[number];
export type QmeSwitch = Effect | 'tuner';
export type QmeActivity =
  { type: 'preset'; slot: number } | { type: 'switch'; control: QmeSwitch; on: boolean } | { type: 'ctrl'; index: number } | { type: 'expression'; source: 'volume' | 'exp1'; position: number };

const switches = Object.entries(QME100_SWITCHES) as [QmeSwitch, number][];

// A notification can arrive between pages of a preset. Do not feed effect
// changes into the library snapshot or assume that CTRL has a fixed mapping.
export function qmeNotifications() {
  const banks = new Map<number, number>();
  return (bytes: Uint8Array): QmeActivity[] => {
    const status = bytes[0]!;
    const channel = status & 15;
    const a = bytes[1]!,
      b = bytes[2]!;
    if ((status & 240) === 0xb0 && bytes.length === 3 && a < 128 && b < 128) {
      if (a === 11 && b <= 100) return [{ type: 'expression', source: 'exp1', position: b }];
      if (a === 0) banks.set(channel, b);
      const control = switches.find(([, cc]) => cc === a)?.[0];
      if (control) return [{ type: 'switch', control, on: b >= 64 }];
      if (a >= 71 && a <= 73 && b > 0) return [{ type: 'ctrl', index: a - 70 }];
      return [];
    }
    if ((status & 240) === 0xc0 && bytes.length === 2 && a < 126) {
      const slot = (banks.get(channel) ?? 0) * 126 + a;
      return slot < QME100_COUNT ? [{ type: 'preset', slot }] : [];
    }
    if (!PREFIX.every((n, i) => bytes[i] === n) || bytes[8] !== 18 || bytes[10] !== 0 || bytes[11] !== 0 || bytes[12] !== 0 || bytes.at(-1) !== 247 || bytes.length !== 14 + bytes[9]! * 2) return [];
    const payload = bytes.subarray(13, -1);
    if (payload.some((n) => n > 15)) return [];
    const record = collapse(payload);
    if (record.length === 8 && record[0] === 8 && record[1] === 16 && record[2] === 4 && record[3] === 0 && !record[4] && !record[5] && record[6]! < QME100_COUNT && !record[7])
      return [{ type: 'preset', slot: record[6]! }];
    // Firmware 1.3.0 sends a separate CTRL notification after the block
    // updates. Both the on and off transitions represent a physical press.
    if (record.length === 12 && record[0] === 15 && record[1] === 0 && record[2] === 8 && record[3] === 0 && record[4]! < 3 && record[5]! <= 1) return [{ type: 'ctrl', index: record[4]! + 1 }];
    // The factory EXP 1 volume assignment reports VOL's level as a float.
    if (record.length === 16 && record[0] === 5 && record[1] === 0 && record[2] === 12 && record[3] === 0 && record[4] === 11 && record[5] === 0) {
      const position = new DataView(record.buffer, record.byteOffset, record.byteLength).getFloat32(12, true);
      return Number.isFinite(position) && position >= 0 && position <= 100 ? [{ type: 'expression', source: 'volume', position }] : [];
    }
    const events: QmeActivity[] = [];
    for (let offset = 0; offset < record.length; offset += 8) {
      const block = QME100_BLOCKS[record[offset + 4]!];
      const flag = record[offset + 5]!;
      if (offset + 8 > record.length || record[offset] !== 21 || record[offset + 1] !== 0 || record[offset + 2] !== 4 || record[offset + 3] !== 0 || !block || flag > 1) return [];
      events.push({ type: 'switch', control: block, on: flag === 1 });
    }
    return events;
  };
}

export type QmeModelChange = { block: QmePreset['chain'][number]['id']; code: number; defaults: { id: number; value: number }[] };
export function qmeModelCopy(preset: QmePreset, model: QmeModelChange) {
  const index = QME100_BLOCKS.indexOf(model.block);
  if (index < 0 || !Number.isInteger(model.code) || model.code < 0 || model.code > 0xffffffff) throw Error('Invalid model');
  const bytes = Uint8Array.from(preset.bytes);
  const data = new DataView(bytes.buffer);
  const offset = 120 + index * 72;
  data.setUint32(offset + 8, model.code, true);
  for (const { id, value } of model.defaults) {
    if (!Number.isInteger(id) || id < 0 || id >= 15 || !Number.isFinite(Math.fround(value)) || (model.block === 'CAB' && ![1, 5, 6].includes(id))) throw Error('Invalid model default');
    data.setFloat32(offset + 12 + 4 * id, value, true);
  }
  return parseQmePreset(bytes);
}

export type QmeParameterChange = {
  block: QmePreset['chain'][number]['id'];
  id: number;
  value: number;
  min: number;
  max: number;
  step: number;
  options?: number[];
};

// Only touch explicitly described float controls. Unused CAB words can contain arbitrary data.
function parameterOffset(preset: QmePreset, change: QmeParameterChange) {
  const { block, id, value, min, max, step, options } = change;
  const index = QME100_BLOCKS.indexOf(block);
  const original = preset.chain.find((b) => b.id === block)?.parameters[id];
  if (index < 0 || !Number.isInteger(id) || id < 0 || id >= 15 || original == null || (block === 'CAB' && ![1, 5, 6].includes(id))) throw new Error('Unknown parameter');
  if (
    ![value, Math.fround(value), min, max, step].every(Number.isFinite) ||
    step <= 0 ||
    value < min ||
    value > max ||
    min >= max ||
    (options ? !options.includes(value) : Math.abs((value - min) / step - Math.round((value - min) / step)) > 0.001)
  )
    throw new RangeError('Invalid parameter');
  return 132 + index * 72 + id * 4;
}

export function qmeParameterCopy(preset: QmePreset, changes: readonly QmeParameterChange[]) {
  const bytes = Uint8Array.from(preset.bytes);
  const view = new DataView(bytes.buffer);
  for (const change of changes) view.setFloat32(parameterOffset(preset, change), change.value, true);
  return parseQmePreset(bytes);
}

export type QmePresetEdit = {
  name?: string;
  models?: readonly QmeModelChange[];
  changes?: readonly QmeParameterChange[];
};

export function validQmeName(name: string) {
  return name.trim().length > 0 && name.length <= QME100_NAME_MAX && !/[^\x20-\x7e]/.test(name);
}

/** Only replace explicitly edited fields, including when exporting a renamed file. */
export function qmePresetCopy(preset: QmePreset, edit: QmePresetEdit) {
  let copy = preset;
  for (const model of edit.models ?? []) copy = qmeModelCopy(copy, model);
  if (edit.changes?.length) copy = qmeParameterCopy(copy, edit.changes);
  if (edit.name === undefined) return copy;
  if (!validQmeName(edit.name)) throw new RangeError('Invalid QME-100 preset name');
  const name = edit.name.trim();
  if (name === copy.name) return copy;
  const bytes = Uint8Array.from(copy.bytes);
  bytes.fill(0, NAME_OFFSET, NAME_END);
  bytes.set(new TextEncoder().encode(name), NAME_OFFSET);
  return parseQmePreset(bytes);
}

// The device regenerates these padding bytes between reads, even without edits.
function samePreset(a: QmePreset, b: QmePreset) {
  return a.bytes.every((v, i) => v === b.bytes[i] || (i >= 22 && i < 28) || (i >= 44 && i < 100) || (i >= 106 && i < 108) || (i >= 1158 && (i - 1158) % 12 < 2));
}

function presetPackets(preset: QmePreset) {
  const slot = preset.slot;
  const payload = Uint8Array.of(0, 0, 4, 0, 1, 0, slot, 0, 1, 0, 4, 0, slot, 0, slot, 0, ...preset.bytes.subarray(8));
  const frames: Uint8Array[] = [];
  for (let i = 0; i < payload.length; i += 183) {
    frames.push(Uint8Array.of(...PREFIX, 18, payload.length & 127, payload.length >> 7, i & 127, i >> 7, ...expand(payload.subarray(i, i + 183)), 247));
  }
  return frames;
}

/** One listener owns the port. A scan never overlaps two requests, even on cancellation. */
export function qmeReader(port: MidiPort, onChannel: (bytes: Uint8Array) => void, onActivity?: (event: QmeActivity, frame?: Uint8Array) => void) {
  const decode = qmeNotifications();
  let generation = 0;
  let closed = false;
  let detected: string | null = null;
  let pending: { receive: (bytes: Uint8Array) => void; cancel: () => void } | null = null;
  port.listen((bytes) => {
    if (closed) return;
    for (const event of decode(bytes)) {
      if (event.type === 'preset') generation++;
      onActivity?.(event, bytes);
    }
    if (bytes[0]! < 0xf0) onChannel(bytes);
    else pending?.receive(bytes);
  });
  function exchange<T>(bytes: Uint8Array, accept: (frame: Uint8Array) => T | null): Promise<T> {
    return new Promise((resolve, reject) => {
      if (closed || pending) throw new Error('QME-100 unavailable');
      function finish(value: T | null, error?: unknown) {
        clearTimeout(timeout);
        pending = null;
        if (value !== null) resolve(value);
        else reject(error);
      }
      const timeout = setTimeout(() => finish(null, new Error('QME-100 timeout')), 2000);
      pending = {
        cancel: () => finish(null, new Error('QME-100 disconnected')),
        receive(frame) {
          try {
            const value = accept(frame);
            if (value !== null) finish(value);
          } catch (error) {
            finish(null, error);
          }
        },
      };
      try {
        port.send(bytes);
      } catch (error) {
        finish(null, error);
      }
    });
  }

  // Both live selection and individual global settings use editor records.
  // Preset uploads use their own multi-page framing.
  function editorRecord(payload: number[]) {
    return Uint8Array.of(...PREFIX, 0x12, payload.length, 0, 0, 0, ...expand(payload), 0xf7);
  }
  async function globals() {
    if (detected !== '1.3.0') throw new Error('QME-100 firmware 1.3.0 required');
    return exchange(qmeVersionRequest(), recordPages(814, parseQmeGlobals));
  }
  async function checkActive(original: QmePreset) {
    if (detected !== '1.3.0') throw Error('Unsupported firmware');
    const saved = await exchange(qmeReadRequest(original.slot), qmePages(original.slot));
    if (!samePreset(original, saved)) throw Error('stale');
    let active: number | undefined;
    const version = await exchange(
      qmeVersionRequest(),
      qmeVersionPages((slot) => {
        active = slot;
      }),
    );
    if (version !== detected || active !== original.slot) throw Error('inactive');
    return saved;
  }
  async function savePreset(original: QmePreset, edit: QmePresetEdit) {
    const saved = await checkActive(original);
    const target = qmePresetCopy(saved, edit);
    if (samePreset(saved, target)) return saved;
    generation++;
    const frames = presetPackets(target);
    const last = frames.pop()!;
    for (const frame of frames) {
      if (closed || pending) throw Error('disconnected');
      port.send(frame);
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    const ack = editorRecord([16, 32, 4, 0, 0, 0, 0, 0]);
    // A lost ACK can still mean a committed write. Never retry it. Verify by direct read.
    await exchange(last, (frame) => (frame.length === ack.length && ack.every((v, i) => frame[i] === v) ? true : null)).catch(() => null);
    await new Promise((resolve) => setTimeout(resolve, 1300));
    const verified = await exchange(qmeReadRequest(saved.slot), qmePages(saved.slot));
    if (!samePreset(target, verified)) throw Error('unverified');
    return verified;
  }
  return {
    globals,
    async previewParameters(original: QmePreset) {
      await checkActive(original);
      const slot = original.slot;
      const select = editorRecord([8, 16, 4, 0, 0, 0, slot, 0]);
      await exchange(select, (frame) => (frame.length === select.length && select.every((v, i) => frame[i] === v) ? true : null));
      const session = generation;
      return (change: QmeParameterChange) => {
        if (closed || pending || session !== generation) throw Error('inactive');
        parameterOffset(original, change);
        const index = QME100_BLOCKS.indexOf(change.block);
        const data = new DataView(new ArrayBuffer(8));
        data.setUint32(0, original.chain.find((b) => b.id === change.block)!.algorithm, true);
        data.setFloat32(4, change.value, true);
        // Firmware can suppress repeated parameter ACKs until SAVE. These are transient edits.
        port.send(editorRecord([0, 0, 4, 0, 1, 0, slot, 0, 5, 0, 12, 0, index, change.id, 0, 0, ...new Uint8Array(data.buffer)]));
      };
    },
    savePreset,
    saveParameters(original: QmePreset, changes: readonly QmeParameterChange[], model?: QmeModelChange) {
      return savePreset(original, { changes, models: model ? [model] : [] });
    },
    async applyGlobals(original: QmeGlobals, draft: QmeGlobals) {
      const changes = qmeGlobalKeys.filter((key) => original[key] !== draft[key]).map((key) => ({ key, frame: editorRecord(qmeGlobalRecord(key, draft[key])) }));
      let current = await globals();
      for (const { key, frame } of changes) {
        if (current[key] === draft[key]) continue;
        if (closed || pending || current[key] !== original[key]) throw new Error('QME-100 settings changed');
        port.send(frame);
        // Some units suppress repeated echoes. Verify against the full table.
        await new Promise((resolve) => setTimeout(resolve, 180));
        current = await globals();
        if (current[key] !== draft[key]) throw new Error('QME-100 setting not confirmed');
      }
      return current;
    },
    async version() {
      detected = null;
      detected = await exchange(
        qmeVersionRequest(),
        qmeVersionPages((slot) => onActivity?.({ type: 'preset', slot })),
      );
      return detected;
    },
    // The bootloader keeps the same MIDI name. This is the only bootloader
    // request the editor can issue. It neither restarts nor starts a transfer.
    async bootIdentityFrame() {
      detected = null;
      const query = Uint8Array.of(0xf0, 0x7e, 0x48, 1, 0xf7);
      return exchange(query, (frame) => (query.subarray(0, 3).every((b, i) => frame[i] === b) ? frame : null));
    },
    async read(slot: number): Promise<QmePreset> {
      return exchange(qmeReadRequest(slot), qmePages(slot));
    },
    async audition(firmware: string, slot: number, block: string, code: number, channel: number) {
      if (firmware !== '1.3.0' || detected !== firmware) throw new Error('QME-100 firmware 1.3.0 required');
      checkSlot(slot);
      const { target } = qmeTarget(block, code);
      const index = QME100_BLOCKS.indexOf(target);
      const enable = qme100Message(channel, { type: 'switch', control: target, on: true });
      const select = editorRecord([8, 16, 4, 0, 0, 0, slot, 0]);
      await exchange(select, (frame) => (frame.length === select.length && select.every((byte, i) => byte === frame[i]) ? true : null));
      const id = [code & 255, (code >>> 8) & 255, (code >>> 16) & 255, code >>> 24];
      const model = [0x16, 0, 8, 0, index];
      const update = editorRecord([0, 0, 4, 0, 1, 0, slot, 0, ...model, 127, 0, 0, ...id]);
      const reply = editorRecord([...model, 0, 0, 0, ...id]);
      await exchange(update, (frame) => {
        // Two bytes in the echoed model record vary across requests.
        if (frame.length !== reply.length || !reply.every((b, i) => (i >= 25 && i < 29 ? frame[i]! <= 15 : b === frame[i]))) return null;
        return true;
      });
      if (closed) throw new Error('QME-100 disconnected');
      port.send(enable);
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

/** Export a new file, preserving the stored preset, its routing and inactive control fields. */
export function qmeEffectCopy(preset: QmePreset, block: string, code: number) {
  const { effect, target } = qmeTarget(block, code);
  const index = QME100_BLOCKS.indexOf(target);
  const bytes = Uint8Array.from(preset.bytes);
  const offset = 120 + index * 72;
  bytes[offset + 5] = 1;
  const data = new DataView(bytes.buffer);
  data.setUint32(offset + 8, effect.code, true);
  for (const p of effect.controls) data.setFloat32(offset + 12 + 4 * p.id, p.initial, true);
  return parseQmePreset(bytes);
}
