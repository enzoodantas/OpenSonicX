/**
 * Experimental QME-100 transfer model. No port access. Only the loopback
 * simulator and read-only identity parser are exposed by the editor.
 * Identity and return without a transfer were verified on a real QME-100.
 * Flash commands, ACKs and recovery after interruption remain unverified.
 * See THIRD_PARTY_NOTICES.md for the related Matribox Studio Pro protocol.
 */
import { collapse, expand } from './frame.ts';
import { verifyQmeFirmware, type QmeSection } from './qme100-firmware.ts';

// Identity captured on USB 84ef:0281. The application (84ef:0280) uses the same MIDI port name.
export const QME100_BOOT_PROFILE = { model: 'QME-100', version: 'V1.0.0', packetSize: 180 } as const;

const message = (...data: number[]) => Uint8Array.of(0xf0, 0x7e, 0x48, ...data, 0xf7);
const ack = message(3, 127);
const nak = message(3, 126);
const equal = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i]);

function body(frame: Uint8Array, command: number) {
  if (frame[0] !== 240 || frame[1] !== 126 || frame[2] !== 72 || frame[3] !== command || frame.at(-1) !== 247 || frame.subarray(4, -1).some((b) => b > 127))
    throw new Error('Unexpected bootloader response');
  return frame.subarray(4, -1);
}

export function qmeBootIdentity(frame: Uint8Array) {
  const reply = body(frame, 1);
  if (reply.length !== 34) throw new Error('Unknown bootloader record');
  const field = (i: number) => String.fromCharCode(...reply.subarray(i, i + 16)).replace(/[\0 ]+$/, '');
  const model = field(0);
  const version = field(16);
  const packetSize = collapse(reply.subarray(32))[0]!;
  if (model !== 'QME-100' || !/^[ -~]+$/.test(version) || !packetSize) throw new Error('Incompatible bootloader');
  return { model, version, packetSize };
}

function nibbles(n: number) {
  return expand([n >>> 24, n >>> 16, n >>> 8, n]);
}

function packet(data: Uint8Array, size: number, index: number) {
  const frame = new Uint8Array(8 + 2 * size);
  frame.set([240, 126, 72, 4, index & 127]);
  let sum = 0;
  for (let i = 0; i < size; i++) {
    const value = data[index * size + i] ?? 255;
    frame[5 + 2 * i] = value >>> 4;
    frame[6 + 2 * i] = value & 15;
    sum += (value >>> 4) + (value & 15);
  }
  frame.set([(sum >>> 4) & 15, sum & 15, 247], frame.length - 3);
  return frame;
}

function* acknowledged(frame: Uint8Array, retries = 0): Generator<Uint8Array, void, Uint8Array> {
  for (;;) {
    const response = yield frame;
    if (equal(response, ack)) return;
    if (!equal(response, nak) || retries-- <= 0) throw new Error('Transfer not acknowledged');
  }
}

// Each advance consumes one reply. Never advance or silently resend on timeout.
export function* qmeUpdateSequence(bytes: Uint8Array, sections: readonly QmeSection[]): Generator<Uint8Array, void, Uint8Array> {
  const { packetSize } = qmeBootIdentity(yield message(1));
  for (const { id, size, offset } of sections) {
    const data = bytes.subarray(offset, offset + size);
    if (data.length !== size || size <= 0) throw new Error('Incomplete section');
    const count = Math.ceil(size / packetSize);
    yield* acknowledged(message(127, id));
    yield* acknowledged(message(2, ...nibbles(size), ...nibbles(count)));
    for (let i = 0; i < count; i++) yield* acknowledged(packet(data, packetSize, i), 3);
    yield* acknowledged(message(5, 123));
  }
  const id = body(yield message(7), 7);
  if (!id.length || id.length % 2 || id.some((b) => b > 15)) throw new Error('Invalid MCU reply');
  yield message(9);
}

export type QmeSimulation = {
  sections: (QmeSection & { packets: number })[];
  packetSize: number;
  packets: number;
  sha256: string;
};

/** Independent receiver. Decode each frame, compare it against the input,
 * including the final short packet, then acknowledge it entirely in memory. */
export async function simulateQmeUpdate(input: Uint8Array, progress?: (done: number, total: number) => void, packetSize: number = QME100_BOOT_PROFILE.packetSize): Promise<QmeSimulation> {
  if (!Number.isInteger(packetSize) || packetSize < 1 || packetSize > 255) throw new RangeError('Invalid mock packet size');
  const { bytes, sections, sha256 } = await verifyQmeFirmware(input);
  const sequence = qmeUpdateSequence(bytes, sections);
  let step = sequence.next();
  function receive(command: number) {
    if (step.done) throw new Error('Transfer ended early');
    return body(step.value, command);
  }
  function expect(command: number, data: number[] = []) {
    if (!equal(receive(command), Uint8Array.from(data))) throw new Error('Invalid simulated command');
  }
  expect(1);
  const { model, version } = QME100_BOOT_PROFILE;
  const identity = new TextEncoder().encode(model.padEnd(16, '\0') + version.padEnd(16, '\0'));
  step = sequence.next(message(1, ...identity, packetSize >> 4, packetSize & 15));
  const plan = sections.map((section) => ({ ...section, packets: Math.ceil(section.size / packetSize) }));
  const total = plan.reduce((n, s) => n + s.packets, 0);
  let done = 0;
  progress?.(0, total);
  for (const { id, size, offset, packets } of plan) {
    expect(127, [id]);
    step = sequence.next(ack);
    const header = collapse(receive(2));
    const view = new DataView(header.buffer, header.byteOffset, header.length);
    if (header.length !== 8 || view.getUint32(0) !== size || view.getUint32(4) !== packets) throw new Error('Invalid simulated header');
    for (let i = 0; i < packets; i++) {
      step = sequence.next(ack);
      const frame = receive(4);
      const payload = frame.subarray(1, -2);
      const decoded = collapse(payload);
      const checksum = payload.reduce((n, b) => n + b, 0) % 256;
      if (frame[0] !== i % 128 || decoded.length !== packetSize || collapse(frame.subarray(-2))[0] !== checksum) throw new Error('Invalid simulated packet');
      for (let j = 0; j < decoded.length; j++) {
        const pos = i * packetSize + j;
        if (decoded[j] !== (pos < size ? bytes[offset + pos] : 255)) throw new Error('Simulated byte mismatch');
      }
      done++;
      if (progress && done % 2048 === 0) {
        progress(done, total);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    step = sequence.next(ack);
    expect(5, [123]);
    step = sequence.next(ack);
  }
  expect(7);
  step = sequence.next(message(7, 0, 1));
  expect(9);
  if (!sequence.next().done || done !== total) throw new Error('Incomplete simulation');
  progress?.(done, total);
  return { sections: plan, packetSize, packets: done, sha256 };
}

/** Replay a chronological bidirectional .syx trace without opening any MIDI port.
 * The trace is private. Diagnostics identify the first divergent frame only. */
export function compareQmeTrace(bytes: Uint8Array, sections: readonly QmeSection[], trace: Uint8Array) {
  let cursor = 0;
  let frames = 0;
  let packets = 0;
  let retries = 0;
  let packetSize = 0;
  function read() {
    frames++;
    const end = trace.indexOf(247, cursor);
    if (trace[cursor] !== 240 || end < 0 || end - cursor > 517) throw new Error('Incomplete or invalid SysEx frame');
    const frame = trace.subarray(cursor, end + 1);
    cursor = end + 1;
    return frame;
  }
  const expected = qmeUpdateSequence(bytes, sections);
  let next = expected.next();
  try {
    while (!next.done) {
      const sent = read();
      if (!equal(sent, next.value)) throw new Error('Host message differs from transfer model');
      if (sent[3] === 9) {
        next = expected.next();
        break;
      }
      const reply = read();
      if (sent[3] === 1) packetSize = qmeBootIdentity(reply).packetSize;
      if (sent[3] === 4) {
        if (equal(reply, nak)) retries++;
        else packets++;
      }
      next = expected.next(reply);
    }
    if (!next.done || cursor !== trace.length) {
      frames++;
      throw new Error('Unexpected end or extra data');
    }
  } catch (error) {
    throw new Error(`SysEx #${frames} · ${error instanceof Error ? error.message : 'Trace mismatch'}`);
  }
  return { packetSize, packets, retries, frames };
}
