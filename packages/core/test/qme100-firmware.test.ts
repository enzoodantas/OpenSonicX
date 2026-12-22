import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { crc16Modbus } from '../src/clo/codec.ts';
import { QME130_SIZE, verifyQmeBackup, verifyQmeFirmware } from '../src/qme100-firmware.ts';
import { compareQmeTrace, QME100_BOOT_PROFILE, qmeBootIdentity, qmeUpdateSequence, qmeVirtualBootloader, simulateQmeUpdate } from '../src/qme100-bootloader.ts';
import { QME100_COUNT, parseQmePreset, qmeLabel, qmePrst } from '../src/qme100-preset.ts';

const frame = (...body: number[]) => Uint8Array.of(240, 126, 72, ...body, 247);
const ack = frame(3, 127);
const nak = frame(3, 126);
function hello(size = 2, model = 'QME-100') {
  return frame(1, ...new TextEncoder().encode(model.padEnd(16, '\0') + 'V1.0'.padEnd(16, '\0')), size >> 4, size & 15);
}

function transfer(length = 3) {
  const bytes = Uint8Array.of(0xab, 0x12, 0xfe, ...Array(Math.max(0, length - 3)).fill(0));
  return qmeUpdateSequence(bytes, [{ id: 0, label: 'MCU', size: length, address: 0, crc: 0, offset: 0 }]);
}

test('USB 84ef:0281 identifies the QME-100 bootloader and its actual packet size', () => {
  // Only the generic 39-byte identity, no unit ID or presets.
  const reply = Buffer.from('f07e4801514d452d31303000000000000000000056312e302e30000000000000000000000b04f7', 'hex');
  assert.deepEqual(qmeBootIdentity(reply), QME100_BOOT_PROFILE);
  assert.throws(() => qmeBootIdentity(reply.subarray(0, -1)));
  reply[36] = 16;
  assert.throws(() => qmeBootIdentity(reply));
});

test('QME-100 simulation checks identity, packet numbers, final padding, checksum and section boundaries', () => {
  assert.throws(() => qmeBootIdentity(hello(2, 'QME-200')));
  assert.throws(() => qmeBootIdentity(hello(0)));
  assert.throws(() => qmeBootIdentity(hello().slice(1)));
  const seq = transfer();
  assert.deepEqual(seq.next().value, frame(1));
  assert.deepEqual(seq.next(hello()).value, frame(127, 0));
  assert.deepEqual(seq.next(ack).value, frame(2, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0, 2));
  const first = frame(4, 0, 10, 11, 1, 2, 1, 8);
  assert.deepEqual(seq.next(ack).value, first);
  assert.deepEqual(seq.next(nak).value, first);
  assert.deepEqual(seq.next(ack).value, frame(4, 1, 15, 14, 15, 15, 3, 11));
  assert.deepEqual(seq.next(ack).value, frame(5, 123));
  assert.deepEqual(seq.next(ack).value, frame(7));
  assert.deepEqual(seq.next(frame(7, 1, 2)).value, frame(9));
  assert.equal(seq.next().done, true);
});

test('7-bit packet counter wraps and retries are limited to explicit data NAKs', () => {
  const seq = transfer(129);
  seq.next();
  seq.next(hello(1));
  seq.next(ack);
  for (let i = 0; i <= 128; i++) {
    const pkt = seq.next(ack).value;
    assert.ok(pkt);
    assert.equal(pkt[4], i % 128);
  }
  for (let i = 0; i < 3; i++) seq.next(nak);
  assert.throws(() => seq.next(nak), /acknowledged/);
  assert.equal(seq.next().done, true);
  for (const wrong of [nak, frame(6), frame(3, 127, 0), frame(7), new Uint8Array()]) {
    const stopped = transfer();
    stopped.next();
    stopped.next(hello());
    assert.throws(() => stopped.next(wrong), /acknowledged/);
    assert.equal(stopped.next().done, true);
  }
});

// Synthetic container has structurally correct sizes and CRC fields but no vendor data.
function synthetic() {
  const bytes = new Uint8Array(QME130_SIZE);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode('HTFW'));
  bytes[6] = 1;
  view.setUint32(8, bytes.length, true);
  bytes.set(new TextEncoder().encode('QME-100'), 12);
  bytes.set([86, 1, 3, 0, 0, 0, 4, 0], 28);
  view.setUint32(36, bytes.length - 120, true);
  let offset = 0;
  const parts = [
    [0, 0x20000, 3264516],
    [1, 0x700000, 258048],
    [2, 0x4e0000, 131072],
    [16, 0x500000, 1793400],
  ] as const;
  for (const [i, [id, addr, len]] of parts.entries()) {
    const p = 56 + i * 16;
    view.setUint16(p, crc16Modbus(bytes.subarray(120 + offset, 120 + offset + len)));
    bytes[p + 3] = id;
    view.setUint32(p + 4, addr, true);
    view.setUint32(p + 8, offset, true);
    view.setUint32(p + 12, len, true);
    offset += len;
  }
  view.setUint16(4, crc16Modbus(bytes.subarray(6)));
  return bytes;
}

test('wrong model, length, table, section CRC, overall CRC and unrecognized digest all block simulation', async () => {
  const bytes = synthetic();
  await assert.rejects(verifyQmeFirmware(bytes.subarray(1)), /size/);
  for (const [i, pattern] of [
    [16, /header/],
    [30, /header/],
    [64, /section/],
    [119, /section/],
    [120, /CRC/],
    [4, /checksum/],
  ] as const) {
    const bad = bytes.slice();
    bad[i] = bad[i]! ^ 1;
    await assert.rejects(verifyQmeFirmware(bad), pattern);
  }
  let started = false;
  await assert.rejects(
    simulateQmeUpdate(bytes, () => {
      started = true;
    }),
    /Unknown QME-100 image/,
  );
  assert.equal(started, false);
});

test('198 backup entries must be valid and ordered, then compared on stable preset fields', () => {
  const live = Array.from({ length: QME100_COUNT }, (_, slot) => {
    const b = new Uint8Array(1200);
    b[6] = b[12] = b[104] = slot;
    for (let i = 0; i < 12; i++) {
      b[108 + i] = i;
      b.set([20, 0, 68, 0, i, 1, 15, 0], 120 + i * 72);
    }
    return parseQmePreset(b);
  });
  const presets = live.map((p) => ({ slot: qmeLabel(p.slot), name: p.name, prst: Buffer.from(qmePrst(p)).toString('base64') }));
  const json = () => JSON.stringify({ format: 'QME-100/prst-base64', version: 1, presets });
  assert.throws(() => verifyQmeBackup(json(), live.slice(1)));
  live[13]!.bytes[78] = 33;
  assert.equal(verifyQmeBackup(json(), live), 0);
  live[0]!.bytes[132] = 1;
  assert.equal(verifyQmeBackup(json(), live), 1);
  const original = presets[0]!;
  presets[0] = presets[1]!;
  assert.throws(() => verifyQmeBackup(json(), live));
  const broken = Buffer.from(original.prst, 'base64');
  broken[350] = 42;
  presets[0] = { ...original, prst: broken.toString('base64') };
  assert.throws(() => verifyQmeBackup(json(), live), /Invalid preset file/);
  presets.pop();
  assert.throws(() => verifyQmeBackup(json(), live));
});

test('opt-in official QME-100 file completes all four sections', { skip: !process.env.QME_FIRMWARE }, async () => {
  const input = readFileSync(process.env.QME_FIRMWARE!);
  const result = await simulateQmeUpdate(input);
  assert.deepEqual(
    result.sections.map((s) => s.packets),
    [18137, 1434, 729, 9964],
  );
  assert.equal(result.packetSize, 180);
  assert.equal(result.packets, 30264);
  const other = await simulateQmeUpdate(input, undefined, 185);
  assert.equal(
    other.packets,
    other.sections.reduce((n, s) => n + Math.ceil(s.size / 185), 0),
  );
});

test('replay compares both directions and fails on missing, mismatched and extra frames', () => {
  const data = Uint8Array.of(0x12);
  const parts = [{ id: 0, label: 'MCU', size: 1, address: 0, crc: 0, offset: 0 }];
  const packet = frame(4, 0, 1, 2, 0, 3);
  const capture = Buffer.concat([
    frame(1),
    hello(1),
    frame(127, 0),
    ack,
    frame(2, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1),
    ack,
    packet,
    nak,
    packet,
    ack,
    frame(5, 123),
    ack,
    frame(7),
    frame(7, 0, 1),
    frame(9),
  ]);
  const replay = (trace: Uint8Array) => compareQmeTrace(data, parts, trace);
  assert.deepEqual(replay(capture), { packetSize: 1, packets: 1, retries: 1, frames: 15 });
  assert.throws(() => replay(capture.subarray(0, -1)), /#15/);
  assert.throws(() => replay(Buffer.concat([capture, ack])), /#16/);
  data[0] = 0;
  assert.throws(() => replay(capture), /#7/);
});

function virtualTransfer(action?: 'nak' | 'refuse' | 'silence') {
  const bytes = Uint8Array.of(0xab, 0x12, 0xfe);
  const part = { id: 0, label: 'MCU', size: bytes.length, address: 0, crc: 0, offset: 0 };
  const device = qmeVirtualBootloader(bytes, [part], 2, action && { packet: 1, action });
  assert.deepEqual(qmeBootIdentity(device.receive(frame(1))!), { ...QME100_BOOT_PROFILE, packetSize: 2 });
  assert.deepEqual(device.receive(frame(127, 0)), ack);
  return device;
}

const header = frame(2, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0, 2);
const first = frame(4, 0, 10, 11, 1, 2, 1, 8);
const last = frame(4, 1, 15, 14, 15, 15, 3, 11);

test('the virtual receiver never advances on a refusal or a lost reply', () => {
  for (const action of ['nak', 'refuse', 'silence'] as const) {
    const { receive, status } = virtualTransfer(action);
    assert.deepEqual(receive(header), ack);
    assert.deepEqual(receive(first), action === 'silence' ? null : nak);
    assert.equal(status().done, 0);
    assert.equal(status().injected, true);
    if (action === 'refuse') {
      assert.deepEqual(receive(first), nak);
      assert.equal(status().refusals, 2);
      assert.equal(status().done, 0);
      continue;
    }
    assert.deepEqual(receive(first), ack);
    assert.deepEqual(receive(last), ack);
    assert.equal(status().done, 2);
    assert.deepEqual(receive(frame(5, 123)), ack);
    assert.deepEqual(receive(frame(7)), frame(7, ...Array.from({ length: 12 }, () => [0, 1]).flat()));
    assert.equal(receive(frame(9)), null);
    assert.equal(status().phase, 'complete');
    assert.throws(() => receive(frame(1)), /closed/);
  }
});

test('the virtual receiver rejects altered data, padding or order even with a matching checksum', () => {
  const wrongCount = header.slice();
  wrongCount[19] = 1;
  assert.throws(() => virtualTransfer().receive(wrongCount), /header/);
  for (const [prefix, bad, reason] of [
    [[], last, /sequence/],
    [[], frame(4, 0, 10, 11, 1, 2, 1, 9), /checksum/],
    [[], frame(4, 0, 10, 11, 2, 1, 1, 8), /data/],
    [[first], first, /sequence/],
    [[first], frame(4, 1, 15, 14, 15, 14, 3, 10), /padding/],
    [[first], frame(5, 123), /Unexpected/],
    [[first, last], frame(5, 0), /payload/],
    [[first, last, frame(5, 123)], frame(9), /Unexpected/],
  ] as const) {
    const { receive, status } = virtualTransfer();
    receive(header);
    for (const prior of prefix) receive(prior);
    assert.throws(() => receive(bad), reason);
    assert.equal(status().phase, 'failed');
    assert.throws(() => receive(first), /closed/);
  }
});

test('one refusal where the counter wraps repeats the same packet and resets at the next section', () => {
  const bytes = Uint8Array.from({ length: 130 }, (_, i) => i);
  const sections = [
    { id: 0, label: 'MCU', size: 129, address: 0, crc: 0, offset: 0 },
    { id: 16, label: 'DSP', size: 1, address: 0, crc: 0, offset: 129 },
  ];
  const device = qmeVirtualBootloader(bytes, sections, 1, { packet: 129, action: 'nak' });
  const sender = qmeUpdateSequence(bytes, sections);
  const packets: Uint8Array[] = [];
  const trace: Uint8Array[] = [];
  let next = sender.next();
  while (!next.done) {
    trace.push(next.value);
    if (next.value[3] === 4) packets.push(next.value);
    const reply = device.receive(next.value);
    if (reply) trace.push(reply);
    next = reply ? sender.next(reply) : sender.next();
  }
  assert.deepEqual(
    packets.slice(-4).map((p) => p[4]),
    [127, 0, 0, 0],
  );
  assert.deepEqual(packets[128], packets[129]);
  assert.notDeepEqual(packets[129], packets[130]);
  assert.deepEqual(device.status(), { phase: 'complete', done: 130, total: 130, refusals: 1, injected: true });
  assert.deepEqual(compareQmeTrace(bytes, sections, Buffer.concat(trace)), { packetSize: 1, packets: 130, retries: 1, frames: 279 });
});

// Digest of the Windows editor's unmodified SysEx output to an isolated
// virtual device. No timing, startup probes, firmware or IDs are committed.
test('QME-100 1.3.0 host bytes match the Matribox II 1.3.1 editor capture', { skip: !process.env.QME_FIRMWARE }, async () => {
  const { bytes, sections } = await verifyQmeFirmware(readFileSync(process.env.QME_FIRMWARE!));
  const receiver = qmeVirtualBootloader(bytes, sections);
  const sender = qmeUpdateSequence(bytes, sections);
  const hash = createHash('sha256');
  let count = 0;
  let step = sender.next();
  while (!step.done) {
    hash.update(step.value);
    count++;
    const reply = receiver.receive(step.value);
    step = reply ? sender.next(reply) : sender.next();
  }
  assert.equal(receiver.status().phase, 'complete');
  assert.equal(count, 30279);
  assert.equal(hash.digest('hex'), 'a4f011899d49af637f6db8e37e9b1c0a309137d1f1f52f4425cf99f78c01a4bb');
});

test('QME-100 V1.0.0 echoes the exact section but an echo cannot approve a header or data', () => {
  const echo = Buffer.from('f07e487f00f7', 'hex');
  function select() {
    const seq = transfer();
    seq.next();
    const location = seq.next(hello()).value;
    assert.ok(location && echo.equals(location));
    return seq;
  }
  assert.throws(() => select().next(frame(127, 1)), /acknowledged/);
  const a = select();
  const header = a.next(echo).value;
  assert.ok(header && header[3] === 2);
  assert.throws(() => a.next(header), /acknowledged/);
  const b = select();
  b.next(echo);
  const packet = b.next(ack).value;
  assert.ok(packet && packet[3] === 4);
  assert.throws(() => b.next(packet), /acknowledged/);
});
