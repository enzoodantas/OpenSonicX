import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isQme100Port, QME100_SLOTS, qme100Message } from '../src/qme100.ts';
import { pedalOfPort } from '../src/pedals.ts';

test('QME-100 USB names do not match the Pro SysEx editor', () => {
  for (const name of ['Matribox II', 'Sonicake Matribox II', 'Matribox II MIDI 1', 'Matribox II:Matribox II MIDI 1 24:0']) {
    assert.equal(isQme100Port(name), true);
    assert.equal(pedalOfPort(name), null);
  }
  for (const name of [null, 'Matribox', 'Matribox III', 'Matribox II PRO', 'Matribox II Pro MIDI 1', 'Midi Through']) assert.equal(isQme100Port(name), false);
});

test('all 198 QME-100 positions use the manual bank/program split at 42C', () => {
  for (let index = 0; index < 198; index++) {
    const bytes = qme100Message(16, { type: 'preset', bank: Math.floor(index / 3) + 1, slot: QME100_SLOTS[index % 3]! });
    assert.deepEqual([...bytes], [0xbf, 0, Math.floor(index / 126), 0xcf, index % 126]);
  }
  for (const bank of [0, 1.5, 67, NaN]) assert.throws(() => qme100Message(1, { type: 'preset', bank, slot: 'B' }), RangeError);
});

test('QME-100 sends standard channel messages with the model-specific limits', () => {
  assert.deepEqual([...qme100Message(1, { type: 'switch', control: 'AMP', on: true })], [176, 50, 127]);
  assert.deepEqual([...qme100Message(4, { type: 'switch', control: 'tuner', on: false })], [179, 58, 0]);
  assert.deepEqual([...qme100Message(1, { type: 'level', control: 'quick3', value: 100 })], [176, 20, 100]);
  assert.deepEqual([...qme100Message(1, { type: 'tap' })], [176, 70, 127]);
  for (const bpm of [40, 127, 128, 250]) assert.deepEqual([...qme100Message(1, { type: 'tempo', bpm })], [176, 68, Math.floor(bpm / 128), 176, 69, bpm % 128]);
  for (const bpm of [39, 250.1, 251, NaN]) assert.throws(() => qme100Message(1, { type: 'tempo', bpm }), RangeError);
  for (const value of [-1, 1.1, 101]) assert.throws(() => qme100Message(1, { type: 'level', control: 'volume', value }), RangeError);
  for (const channel of [0, 17, NaN]) assert.throws(() => qme100Message(channel, { type: 'tap' }), RangeError);
});
