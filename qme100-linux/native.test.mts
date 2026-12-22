import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { qmeVirtualBootloader } from '../packages/core/src/qme100-bootloader.ts';
import { verifyQmeFirmware } from '../packages/core/src/qme100-firmware.ts';
import type { QmePreset } from '../packages/core/src/qme100-preset.ts';
import { roundTrip } from './connection.mts';
import { externalSlots } from './check.mts';
import { decoder, exchangeIO } from './linux-midi.mts';
import { rehearse, transfer } from './transfer.mts';

const id = Buffer.from('f07e4801514d452d31303000000000000000000056312e302e30000000000000000000000b04f7', 'hex');
const ack = Uint8Array.of(240, 126, 72, 3, 127, 247);

test('framing handles fragmented SysEx, multiple replies, clock and channel data', () => {
  const decode = decoder();
  assert.deepEqual(decode.push(Uint8Array.of(0xc0, 1, 240, 126, 248)), []);
  assert.ok(decode.pending());
  assert.deepEqual(decode.push(Uint8Array.of(72, 3, 127, 247, ...ack)), [ack, ack]);
  assert.equal(decode.pending(), false);
  assert.throws(() => decoder().push(Uint8Array.of(240, 240)), /interrompido/);
  assert.throws(() => decoder().push(Uint8Array.of(240, ...new Uint8Array(518))), /máximo/);
});

test('partial writes, stale or duplicate replies and timeouts stop the exchange', async () => {
  const empty = new Uint8Array();
  for (const [chunks, limit, pattern] of [
    [[ack], 6, /pendentes/],
    [[empty, Uint8Array.of(...ack, ...ack)], 6, /excedente/],
    [[empty, Uint8Array.of(...ack, 240)], 6, /excedente/],
    [[empty], 2, /parcial/],
    [[empty], 6, /esgotado/],
  ] as const) {
    let sent = 0;
    let index = 0;
    const io = exchangeIO(
      () => chunks[index++] ?? empty,
      () => {
        sent++;
        return limit;
      },
    );
    await assert.rejects(
      io.request(ack, (x) => x, 10),
      pattern,
    );
    assert.equal(sent, chunks[0] === ack ? 0 : 1);
  }
});

test('a physical rehearsal sends exactly identity and return and rejects other profiles', async () => {
  const sent: string[] = [];
  const record = (msg: Uint8Array) => {
    sent.push(Buffer.from(msg).toString('hex'));
  };
  const response = Buffer.from(id);
  const port = {
    async exchange(frame: Uint8Array) {
      record(frame);
      return response;
    },
    restart: record,
  };
  await roundTrip(port);
  assert.deepEqual(sent, ['f07e4801f7', 'f07e4809f7']);
  response[37] = 5;
  await assert.rejects(roundTrip(port), /desconhecido/);
  assert.equal(sent.length, 3);
  response[37] = 4;
  response[21] = 50;
  await assert.rejects(roundTrip(port), /desconhecido/);
  assert.equal(sent.length, 4);
});

test('IR and Clone slot references include disabled blocks, deduplicate shared slots and exclude factory cabinets', () => {
  const preset = {
    chain: [
      { id: 'CAB', algorithm: 167772229 },
      { id: 'CAB', algorithm: 168820750, enabled: false },
      { id: 'AMP', algorithm: 251658245 },
      { id: 'FX2', algorithm: 251658245 },
      { id: 'FX1', algorithm: 251658244 },
    ],
  } as QmePreset;
  assert.deepEqual(externalSlots([preset]), ['IR 15', 'FX2/AMP Clone 1', 'FX1 Clone 5']);
});

test('native engine finishes a full transfer with one rejection, aborts on silence, bounds retries and verifies the file again', { skip: !process.env.QME_FIRMWARE }, async () => {
  const image = await verifyQmeFirmware(readFileSync(process.env.QME_FIRMWARE!));
  assert.deepEqual(await rehearse(image), { done: 30264, retries: 0 });
  assert.deepEqual(await rehearse(image, { packet: 129, action: 'nak' }), { done: 30264, retries: 1 });
  await assert.rejects(rehearse(image, { packet: 129, action: 'silence' }), /128\/30264 .*Sem resposta/);
  await assert.rejects(rehearse(image, { packet: 129, action: 'refuse' }), /128\/30264 .*not acknowledged/);
  let n = 0;
  const port = {
    async exchange() {
      n++;
      return n === 1 ? id : ack.slice(0, 4);
    },
    restart() {
      assert.fail('unexpected restart');
    },
  };
  await assert.rejects(
    transfer(image, port, () => {}),
    /0x7f .*not acknowledged/,
  );
  assert.equal(n, 2);
  image.bytes[125] = image.bytes[125]! ^ 1;
  await assert.rejects(
    transfer(image, port, () => {}),
    /CRC/,
  );
  assert.equal(n, 2);
});

test('native sender matches the private 1.3.1 editor trace on every transaction', { skip: !process.env.QME_FIRMWARE || !process.env.QME_TRACE }, async () => {
  const image = await verifyQmeFirmware(readFileSync(process.env.QME_FIRMWARE!));
  const trace = readFileSync(process.env.QME_TRACE!);
  let cursor = 0;
  function take() {
    const end = trace.indexOf(247, cursor);
    assert.ok(end > cursor);
    const frame = trace.subarray(cursor, end + 1);
    cursor = end + 1;
    return frame;
  }
  function expect(frame: Uint8Array) {
    assert.ok(take().equals(frame), 'Unexpected outgoing frame');
  }
  const empty = new Uint8Array();
  let next: Uint8Array = empty;
  const io = exchangeIO(
    () => {
      const reply = next;
      next = empty;
      return reply;
    },
    (frame) => {
      expect(frame);
      if (frame[3] !== 9) next = take();
      return frame.length;
    },
  );
  const port = {
    exchange: (frame: Uint8Array, timeout: number) => io.request(frame, (msg) => msg, timeout),
    restart: io.send,
  };
  assert.deepEqual(await transfer(image, port, () => {}), { done: 30264, retries: 0 });
  assert.equal(cursor, trace.length);
});

test('physical profile echoes all four location IDs and returns a 21-byte MCU frame', { skip: !process.env.QME_FIRMWARE }, async () => {
  const image = await verifyQmeFirmware(readFileSync(process.env.QME_FIRMWARE!));
  const receiver = qmeVirtualBootloader(image.bytes, image.sections);
  const sections: number[] = [];
  const port = {
    async exchange(frame: Uint8Array) {
      const reply = receiver.receive(frame);
      assert.ok(reply);
      if (frame[3] === 127) {
        sections.push(frame[4]!);
        return frame.slice();
      }
      // Match the measured size, using only dummy MCU bytes.
      if (frame[3] === 7) return Uint8Array.of(240, 126, 72, 7, ...new Uint8Array(16), 247);
      return reply;
    },
    restart(frame: Uint8Array) {
      receiver.receive(frame);
    },
  };
  assert.deepEqual(await transfer(image, port, () => {}), { done: 30264, retries: 0 });
  assert.deepEqual(sections, [0, 1, 2, 16]);
  assert.equal(receiver.status().phase, 'complete');
});
