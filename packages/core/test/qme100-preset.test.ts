import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32 } from 'node:zlib';
import { expand, collapse } from '../src/frame.ts';
import { QME130_EFFECTS, qmeEffect } from '../src/qme100-effects.ts';
import {
  type QmeActivity,
  qmeParameterCopy,
  qmePresetCopy,
  QME100_NAME_MAX,
  qmeNotifications,
  qmeEffectCopy,
  parseQmePreset,
  qmeLabel,
  qmePages,
  qmePrst,
  qmeReader,
  qmeReadRequest,
  qmeVersionPages,
  qmeVersionRequest,
} from '../src/qme100-preset.ts';
import type { MidiPort } from '../src/link.ts';

function fixture() {
  const bytes = new Uint8Array(1200);
  bytes[6] = bytes[12] = bytes[104] = 197;
  bytes.set(new TextEncoder().encode('Demo'), 28);
  for (let i = 0; i < 12; i++) {
    bytes[108 + i] = 11 - i;
    bytes.set([20, 0, 68, 0, i, i % 2, 15, 0, i, 0, 0, 7], 120 + i * 72);
  }
  const view = new DataView(bytes.buffer);
  view.setFloat32(132 + 2 * 72, 47.5, true);
  view.setUint32(132 + 6 * 72, 0xfffeab12, true);
  bytes[1199] = 253;
  return bytes;
}

function versionPages(minor: number, patch: number) {
  const data = new Uint8Array(814);
  data.set([7, 16, 76, 0, patch, minor, 1, 0]);
  return Array.from({ length: 5 }, (_, i) => {
    const start = i * 185;
    return Uint8Array.of(240, 33, 37, 126, 71, 80, 45, 50, 18, 46, 6, start % 128, start >> 7, ...expand(data.subarray(start, start + 185)), 247);
  });
}

function pages() {
  const data = fixture();
  return Array.from({ length: 7 }, (_, i) => {
    const start = i * 185;
    return Uint8Array.of(240, 33, 37, 126, 71, 80, 45, 50, 18, 48, 9, start % 128, start >> 7, ...expand(data.slice(start, start + 185)), 247);
  });
}

test('QME-100 direct request addresses the same saved slot in all three fields', () => {
  assert.deepEqual([0, 125, 126, 197].map(qmeLabel), ['01A', '42C', '43A', '66C']);
  const req = qmeReadRequest(197);
  assert.equal(req.length, 46);
  assert.deepEqual([...req.slice(0, 13)], [240, 33, 37, 126, 71, 80, 45, 50, 17, 16, 0, 0, 0]);
  assert.deepEqual([...collapse(req.subarray(13, -1))], [0, 0, 4, 0, 1, 0, 197, 0, 1, 0, 4, 0, 197, 0, 197, 0]);
  for (const bad of [-1, 1.1, 198]) assert.throws(() => qmeReadRequest(bad), RangeError);
});

test('QME-100 pages reconstruct in offset order and retain opaque words for export', () => {
  const accept = qmePages(197);
  const packets = pages().reverse();
  assert.equal(accept(Uint8Array.of(0xf0, 0x7e, 0xf7)), null);
  for (const packet of packets.slice(0, -1)) assert.equal(accept(packet), null);
  const preset = accept(packets.at(-1)!);
  assert.ok(preset);
  assert.equal(preset.name, 'Demo');
  assert.equal(preset.chain[0]?.id, 'VOL');
  assert.equal(preset.chain[0]?.enabled, true);
  assert.equal(preset.chain[9]?.parameters[0], 47.5);
  assert.equal(preset.chain[5]?.parameters[0], null);
  assert.equal(preset.chain[5]?.algorithm, 0x07000006);
  const file = qmePrst(preset);
  const view = new DataView(file.buffer);
  assert.equal(file.length, 1259);
  assert.equal(new TextDecoder().decode(file.slice(0, 15)), 'CUSTOM_FLAGTSRP');
  assert.deepEqual(file.slice(55, 1247), fixture().slice(8));
  assert.equal(view.getUint32(1247), crc32(file.slice(55, 1247)));
  assert.equal(view.getUint32(1251, true), 1251);
  assert.equal(
    view.getUint32(1255),
    file.slice(0, 1255).reduce((s, n) => s + n, 0),
  );
});

test('QME-100 rejects stale replies, corrupt pages, invalid order and inconsistent slots', () => {
  const packet = pages()[0]!;
  const accept = qmePages(197);
  accept(packet);
  assert.throws(() => accept(packet), /duplicate/);
  assert.throws(() => pages().forEach(qmePages(196)), /Unexpected/);
  assert.throws(() => qmePages(197)(packet.slice(0, -1)), /Invalid/);
  packet[13] = 16;
  assert.throws(() => qmePages(197)(packet), /nibble/);
  for (const index of [12, 104, 108, 120, 124, 125]) {
    const data = fixture();
    data[index] = 99;
    assert.throws(() => parseQmePreset(data));
  }
  assert.throws(() => parseQmePreset(new Uint8Array(1211)));
});

function notify(...data: number[]) {
  return Uint8Array.of(240, 33, 37, 126, 71, 80, 45, 50, 18, data.length, 0, 0, 0, ...expand(data), 247);
}

test('QME-100 separates hardware CTRL and FX2 state from preset and parameter events', () => {
  const decode = qmeNotifications();
  for (const on of [0, 1, 0, 1]) {
    assert.deepEqual(decode(notify(21, 0, 4, 0, 1, on, 0, 0)), [{ type: 'switch', control: 'FX2', on: Boolean(on) }]);
    assert.deepEqual(decode(notify(15, 0, 8, 0, 0, on, 0, 0, 2, 0, 0, 0)), [{ type: 'ctrl', index: 1 }]);
  }
  assert.deepEqual(decode(notify(8, 16, 4, 0, 0, 0, 182, 0)), [{ type: 'preset', slot: 182 }]);
  assert.deepEqual(decode(notify(8, 16, 4, 0, 24, 0, 1, 0)), []);
  assert.deepEqual(decode(notify(5, 0, 12, 0, 11, 0, 73, 64, 0, 0, 0, 0, 127, 63, 57, 66)), [{ type: 'expression', source: 'volume', position: 46.312007904052734 }]);
  assert.deepEqual(decode(notify(5, 0, 12, 0, 9, 0, 0, 0, 0, 0, 0, 0, 127, 63, 57, 66)), []);
  assert.deepEqual(decode(notify(5, 0, 12, 0, 11, 0, 0, 0, 0, 0, 0, 0, 0, 0, 192, 127)), []);
  assert.deepEqual(decode(Uint8Array.of(176, 11, 100)), [{ type: 'expression', source: 'exp1', position: 100 }]);
  const block = [21, 0, 4, 0, 1, 0, 0, 0];
  assert.deepEqual(decode(notify(...block, 21, 0, 4, 0, 9, 1, 0, 0)), [
    { type: 'switch', control: 'FX2', on: false },
    { type: 'switch', control: 'DLY', on: true },
  ]);
  assert.deepEqual(decode(notify(...block, 21, 0, 4, 0, 9, 2, 0, 0)), []);
  const bad = notify(...block);
  bad[13] = 16;
  assert.deepEqual(decode(bad), []);
  assert.deepEqual(decode(notify(...block).slice(0, -1)), []);
  assert.deepEqual(decode(notify(21, 0, 4, 0, 12, 1, 0, 0)), []);
});

test('QME-100 handles CC thresholds and program banks per channel', () => {
  const decode = qmeNotifications();
  for (const value of [0, 63, 64, 127]) assert.deepEqual(decode(Uint8Array.of(0xb1, 49, value)), [{ type: 'switch', control: 'FX2', on: value >= 64 }]);
  assert.deepEqual(decode(Uint8Array.of(0xb1, 71, 127)), [{ type: 'ctrl', index: 1 }]);
  assert.deepEqual(decode(Uint8Array.of(0xb1, 71, 0)), []);
  assert.deepEqual(decode(Uint8Array.of(0xb1, 0, 1)), []);
  assert.deepEqual(decode(Uint8Array.of(0xc0, 71)), [{ type: 'preset', slot: 71 }]);
  assert.deepEqual(decode(Uint8Array.of(0xc1, 71)), [{ type: 'preset', slot: 197 }]);
  assert.deepEqual(decode(Uint8Array.of(0xc1, 72)), []);
});

test('QME-100 handles channel messages separately, serializes reads and disconnects cleanly', async () => {
  let receive: Parameters<MidiPort['listen']>[0] = null;
  const sent: Uint8Array[] = [];
  const channel: Uint8Array[] = [];
  const events: QmeActivity[] = [];
  const reader = qmeReader(
    {
      listen(fn) {
        receive = fn;
      },
      send(bytes) {
        sent.push(bytes);
      },
    },
    (bytes) => channel.push(bytes),
    (event) => events.push(event),
  );
  const first = reader.read(197);
  await assert.rejects(reader.read(1), /unavailable/);
  const emit = (bytes: Uint8Array) => receive?.(bytes);
  emit(Uint8Array.of(0xb0, 7, 53));
  const packets = pages();
  emit(packets.shift()!);
  emit(notify(21, 0, 4, 0, 1, 0, 0, 0));
  emit(notify(15, 0, 8, 0, 0, 0, 0, 0, 2, 0, 0, 0));
  packets.forEach(emit);
  assert.deepEqual(events, [
    { type: 'switch', control: 'FX2', on: false },
    { type: 'ctrl', index: 1 },
  ]);
  const stored = await first;
  assert.equal(stored.slot, 197);
  assert.equal(stored.chain.find((b) => b.id === 'FX2')?.enabled, true);
  assert.deepEqual(stored.bytes, fixture());
  assert.equal(channel.length, 1);
  assert.equal(sent.length, 1);
  const pending = reader.read(2);
  reader.close();
  await assert.rejects(pending, /disconnected/);
  await assert.rejects(reader.read(2), /unavailable/);
  assert.equal(receive, null);
});

test('firmware 1.3.0 copies change just the requested block, in storage order', () => {
  const original = parseQmePreset(fixture());
  assert.equal(QME130_EFFECTS.length, 6);
  assert.equal(qmeEffect('FX2', 16777286)?.name, 'Digi Octa');
  assert.equal(qmeEffect('MOD', 67108906)?.name, 'Leslee');
  assert.equal(qmeEffect('DLY', 184549420)?.controls[5]?.menu.get(2), 'Right');
  assert.equal(qmeEffect('NR', 33)?.name, 'Gate 3');
  assert.equal(qmeEffect('MOD', 67108909)?.name, 'Auto Swell');
  assert.equal(qmeEffect('RVB', 201326613)?.name, 'Haze');
  assert.throws(() => qmeEffectCopy(original, 'AMP', 33));
  for (const effect of QME130_EFFECTS)
    for (const block of effect.blocks) {
      const copy = qmeEffectCopy(original, block, effect.code);
      const changed = copy.chain.find((b) => b.id === block)!;
      assert.equal(changed.algorithm, effect.code);
      assert.equal(changed.enabled, true);
      for (const control of effect.controls) assert.equal(changed.parameters[control.id], Math.fround(control.initial));
      assert.deepEqual(
        copy.chain.filter((b) => b.id !== block),
        original.chain.filter((b) => b.id !== block),
      );
      assert.deepEqual(copy.bytes.slice(984), original.bytes.slice(984));
      const file = qmePrst(copy);
      assert.equal(new DataView(file.buffer).getUint32(1247), crc32(file.slice(55, 1247)));
    }
  assert.deepEqual(original.bytes, fixture());
});

test('0x1006 identifies app firmware only with all system pages and a matching 0x1007 record', () => {
  assert.deepEqual([...qmeVersionRequest()], [240, 33, 37, 126, 71, 80, 45, 50, 17, 4, 0, 0, 0, 0, 6, 1, 0, 0, 0, 0, 0, 247]);
  const frames = versionPages(2, 1);
  const accept = qmeVersionPages();
  assert.equal(accept(pages()[0]!), null);
  assert.deepEqual(frames.reverse().map(accept), [null, null, null, null, '1.2.1']);
  const physical = versionPages(3, 0);
  assert.deepEqual(collapse(physical[0]!.subarray(13, 29)), Uint8Array.of(7, 16, 76, 0, 0, 3, 1, 0));
  assert.equal(physical.map(qmeVersionPages()).at(-1), '1.3.0');
  const invalid = versionPages(3, 0);
  invalid[0]![14] = 8;
  assert.throws(() => invalid.map(qmeVersionPages()), /Unknown/);
  const duplicate = qmeVersionPages();
  duplicate(frames[1]!);
  assert.throws(() => duplicate(frames[1]!), /duplicate/);
});

test('audition blocks old firmware, unknown model/slot, wrong acknowledgments and persistent writes', async () => {
  let receiver: Parameters<MidiPort['listen']>[0] = null;
  const sent: Uint8Array[] = [];
  const port: MidiPort = {
    listen(fn) {
      receiver = fn;
    },
    send(bytes) {
      sent.push(bytes);
    },
  };
  const deliver = (bytes: Uint8Array) => receiver?.(bytes);
  const link = qmeReader(port, () => {});
  for (const version of ['1.2.1', '1.3.1', '']) await assert.rejects(link.audition(version, 197, 'NR', 33, 1));
  await assert.rejects(link.audition('1.3.0', 197, 'NR', 33, 1));
  assert.equal(sent.length, 0);
  const old = link.version();
  versionPages(2, 1).forEach(deliver);
  assert.equal(await old, '1.2.1');
  await assert.rejects(link.audition('1.3.0', 197, 'NR', 33, 1));
  const identified = link.version();
  versionPages(3, 0).forEach(deliver);
  assert.equal(await identified, '1.3.0');
  assert.deepEqual(sent, [qmeVersionRequest(), qmeVersionRequest()]);
  sent.length = 0;
  await assert.rejects(link.audition('1.3.0', 197, 'AMP', 33, 1));
  await assert.rejects(link.audition('1.3.0', 197, 'NR', 33, 0));
  await assert.rejects(link.audition('1.3.0', 198, 'NR', 33, 1));
  const testModel = link.audition('1.3.0', 197, 'NR', 33, 1);
  assert.deepEqual([...collapse(sent[0]!.subarray(13, -1))], [8, 16, 4, 0, 0, 0, 197, 0]);
  deliver(qmeReadRequest(197));
  assert.equal(sent.length, 1);
  deliver(sent[0]!);
  await Promise.resolve();
  assert.deepEqual([...collapse(sent[1]!.subarray(13, -1))], [0, 0, 4, 0, 1, 0, 197, 0, 22, 0, 8, 0, 5, 127, 0, 0, 33, 0, 0, 0]);
  const ack = (code: number) => Uint8Array.of(...sent[0]!.slice(0, 9), 12, 0, 0, 0, ...expand([22, 0, 8, 0, 5, 0, 128, 255, code, 0, 0, 0]), 247);
  deliver(ack(34));
  await Promise.resolve();
  assert.equal(sent.length, 2);
  deliver(ack(33));
  await testModel;
  assert.deepEqual([...sent[2]!], [176, 51, 127]);
  assert.equal(sent.length, 3);
  const interrupted = link.audition('1.3.0', 0, 'NR', 33, 1);
  link.close();
  await assert.rejects(interrupted, /disconnected/);
  assert.equal(sent.length, 4);
});

test('QME-100 renames only the zero-padded name field and exports a valid PRST', () => {
  const original = parseQmePreset(fixture());
  const full = qmePresetCopy(original, { name: 'X'.repeat(QME100_NAME_MAX) });
  assert.equal(full.bytes[43], 0);
  assert.equal(full.name.length, 15);
  const renamed = qmePresetCopy(full, { name: ' TJB SLAP ' });
  assert.equal(renamed.name, 'TJB SLAP');
  const expected = fixture();
  expected.fill(0, 28, 44);
  expected.set(new TextEncoder().encode('TJB SLAP'), 28);
  assert.deepEqual(renamed.bytes, expected);
  assert.deepEqual(original.bytes, fixture());
  assert.deepEqual(renamed.chain, original.chain);
  assert.equal(qmePresetCopy(original, { name: ' Demo ' }), original);
  const file = qmePrst(renamed);
  assert.deepEqual(file.slice(75, 91), expected.slice(28, 44));
  assert.equal(new DataView(file.buffer).getUint32(1247), crc32(file.subarray(55, 1247)));
  for (const name of ['', '   ', 'X'.repeat(16), 'one\0two', 'a\nb', 'á', '🎸']) {
    assert.throws(() => qmePresetCopy(original, { name }), RangeError);
  }
});

test('QME-100 applies the name, model and control edits to the same copy', () => {
  const original = parseQmePreset(fixture());
  const copy = qmePresetCopy(original, {
    name: 'TJB SLAP',
    models: [{ block: 'FX1', code: 3, defaults: [{ id: 0, value: 20 }] }],
    changes: [{ block: 'FX1', id: 0, min: 0, max: 100, step: 1, value: 25 }],
  });
  const comp = copy.chain.find((b) => b.id === 'FX1')!;
  assert.equal(copy.name, 'TJB SLAP');
  assert.equal(comp.algorithm, 3);
  assert.equal(comp.parameters[0], 25);
  assert.equal(copy.slot, original.slot);
  assert.deepEqual(original.bytes, fixture());
});

test('parameter edits use storage ids, preserve opaque CAB words and reject invalid values', () => {
  const original = parseQmePreset(fixture());
  const edit = { block: 'AMP' as const, id: 0, min: 0, max: 100, step: 0.5, value: 48 };
  const copy = qmeParameterCopy(original, [edit]);
  const expected = fixture();
  new DataView(expected.buffer).setFloat32(132 + 144, 48, true);
  assert.deepEqual(copy.bytes, expected);
  assert.deepEqual(original.bytes, fixture());
  for (const value of [NaN, Infinity, -1, 101, 1.2]) assert.throws(() => qmeParameterCopy(original, [{ ...edit, value }]));
  assert.throws(() => qmeParameterCopy(original, [{ ...edit, options: [0, 1] }]));
  assert.throws(() => qmeParameterCopy(original, [{ ...edit, block: 'CAB', id: 2 }]));
  assert.throws(() => qmeParameterCopy(original, [{ ...edit, id: 15 }]));
});

test('no parameter writes on unsupported firmware, stale data, inactive slot or changed live session', async () => {
  let receive: Parameters<MidiPort['listen']>[0] = null;
  let active = 196;
  let writes = 0;
  const link = qmeReader(
    {
      listen(fn) {
        receive = fn;
      },
      send(bytes) {
        if (bytes[8] === 17) {
          const frames = bytes.length === 22 ? versionPages(3, 0) : pages();
          if (bytes.length === 22) frames[0]!.set(expand([active]), 29);
          for (const frame of frames) receive?.(frame);
        } else {
          writes++;
          receive?.(bytes);
        }
      },
    },
    () => {},
  );
  const original = parseQmePreset(fixture());
  const change = { block: 'AMP' as const, id: 0, min: 0, max: 100, step: 1, value: 55 };
  const rename = () => link.savePreset(original, { name: 'Slap' });
  await assert.rejects(rename(), /firmware/);
  await assert.rejects(link.saveParameters(original, [change]), /firmware/);
  await link.version();
  await assert.rejects(rename(), /inactive/);
  await assert.rejects(link.saveParameters(original, [change]), /inactive/);
  active = 197;
  await assert.rejects(link.savePreset(qmePresetCopy(original, { name: 'Other' }), { name: 'Slap' }), /stale/);
  await assert.rejects(link.savePreset(original, { name: ' ' }), RangeError);
  assert.equal((await link.savePreset(original, { name: 'Demo' })).name, 'Demo');
  await assert.rejects(link.saveParameters(qmeParameterCopy(original, [change]), [change]), /stale/);
  assert.equal(writes, 0);
  const send = await link.previewParameters(original);
  const deliver = (frame: Uint8Array) => receive?.(frame);
  deliver(notify(8, 16, 4, 0, 0, 0, 4, 0));
  assert.throws(() => send(change), /inactive/);
  assert.equal(writes, 1);
  link.close();
});
