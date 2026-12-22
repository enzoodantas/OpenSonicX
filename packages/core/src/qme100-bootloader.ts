/**
 * Experimental QME-100 transfer model. No port access. Only the loopback
 * simulator and read-only identity parser are exposed by the editor.
 * One physical QME-100 completed 1.2.1 to 1.3.0 using the Linux CLI.
 * Recovery from a partial write and physical NAKs remain unverified.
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
    // USB 84ef:0281 echoes the selected location verbatim. Accept an
    // echo only for this command, including the exact requested section ID.
    if (equal(response, ack) || (frame[3] === 127 && equal(response, frame))) return;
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
    // Local safety limit. The Windows editor kept retrying a persistent NAK.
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

export type QmeFault = { packet: number; action: 'nak' | 'silence' | 'refuse' };
type Phase = 'identity' | 'location' | 'header' | 'data' | 'end' | 'mcu' | 'return' | 'complete' | 'failed';

/** Emulate the device side without a MIDI output. The sender can be the
 * generator above, a trace, or a desktop editor in an isolated guest.
 * Only acknowledge data that exactly reconstructs the expected section. */
export function qmeVirtualBootloader(bytes: Uint8Array, sections: readonly QmeSection[], packetSize: number = QME100_BOOT_PROFILE.packetSize, fault?: QmeFault) {
  if (!Number.isInteger(packetSize) || packetSize < 1 || packetSize > 255) throw new RangeError('Invalid mock packet size');
  const plan = sections.map((section) => ({ ...section, packets: Math.ceil(section.size / packetSize) }));
  const total = plan.reduce((n, s) => n + s.packets, 0);
  if (!plan.length || plan.some((s) => !Number.isSafeInteger(s.offset) || !Number.isSafeInteger(s.size) || s.offset < 0 || s.size < 1 || s.offset + s.size > bytes.length))
    throw new Error('Incomplete virtual image');
  if (fault && (!Number.isInteger(fault.packet) || fault.packet < 1 || fault.packet > total)) throw new RangeError('Invalid fault position');
  let phase: Phase = 'identity';
  let section = 0,
    index = 0,
    done = 0,
    refusals = 0;
  let injected = false;

  function expect(frame: Uint8Array, command: number, ...data: number[]) {
    if (!equal(body(frame, command), Uint8Array.from(data))) throw new Error('Unexpected command payload');
  }

  function respond(frame: Uint8Array): Uint8Array | null {
    const part = plan[section]!;
    switch (phase) {
      case 'identity': {
        expect(frame, 1);
        const { model, version } = QME100_BOOT_PROFILE;
        const fields = new TextEncoder().encode(model.padEnd(16, '\0') + version.padEnd(16, '\0'));
        phase = 'location';
        return message(1, ...fields, packetSize >> 4, packetSize & 15);
      }
      case 'location':
        expect(frame, 127, part.id);
        phase = 'header';
        break;
      case 'header': {
        const header = collapse(body(frame, 2));
        const view = new DataView(header.buffer, header.byteOffset, header.length);
        if (header.length !== 8 || view.getUint32(0) !== part.size || view.getUint32(4) !== part.packets) throw new Error('Incorrect section header');
        index = 0;
        phase = 'data';
        break;
      }
      case 'data': {
        const data = body(frame, 4);
        if (data.length !== packetSize * 2 + 3 || data[0] !== index % 128) throw new Error('Unexpected data length or sequence');
        const payload = data.subarray(1, -2);
        const decoded = collapse(payload);
        const checksum = payload.reduce((n, b) => n + b, 0) % 256;
        if (collapse(data.subarray(-2))[0] !== checksum) throw new Error('Packet checksum mismatch');
        for (let j = 0; j < decoded.length; j++) {
          const pos = index * packetSize + j;
          if (decoded[j] !== (pos < part.size ? bytes[part.offset + pos] : 255)) throw new Error('Packet data or padding mismatch');
        }
        if (fault?.packet === done + 1 && (!injected || fault.action === 'refuse')) {
          injected = true;
          if (fault.action === 'silence') return null;
          refusals++;
          return nak.slice();
        }
        done++;
        if (++index === part.packets) phase = 'end';
        break;
      }
      case 'end':
        expect(frame, 5, 123);
        phase = ++section === plan.length ? 'mcu' : 'location';
        break;
      case 'mcu':
        expect(frame, 7);
        phase = 'return';
        // Synthetic bytes only. No serial number from a real pedal.
        return message(7, ...expand(new Uint8Array(12).fill(1)));
      case 'return':
        expect(frame, 9);
        phase = 'complete';
        return null;
      default:
        throw new Error('Virtual transfer is closed');
    }
    return ack.slice();
  }
  return {
    receive(frame: Uint8Array) {
      try {
        return respond(frame);
      } catch (error) {
        phase = 'failed';
        throw error;
      }
    },
    status: () => ({ phase, done, total, refusals, injected }),
    sections: plan,
  };
}

export async function simulateQmeUpdate(input: Uint8Array, progress?: (done: number, total: number) => void, packetSize: number = QME100_BOOT_PROFILE.packetSize): Promise<QmeSimulation> {
  const { bytes, sections, sha256 } = await verifyQmeFirmware(input);
  const device = qmeVirtualBootloader(bytes, sections, packetSize);
  const sequence = qmeUpdateSequence(bytes, sections);
  const { total } = device.status();
  progress?.(0, total);
  let step = sequence.next();
  while (!step.done) {
    const reply = device.receive(step.value);
    const { done, phase } = device.status();
    if (progress && step.value[3] === 4 && done % 2048 === 0) {
      progress(done, total);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    if (!reply && phase !== 'complete') throw new Error('Missing simulated reply');
    step = reply ? sequence.next(reply) : sequence.next();
  }
  const { done, phase } = device.status();
  if (phase !== 'complete' || done !== total) throw new Error('Incomplete simulation');
  progress?.(done, total);
  return { sections: device.sections, packetSize, packets: done, sha256 };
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
