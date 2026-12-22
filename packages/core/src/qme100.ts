import { mbControlChange, mbSwitch } from './matribox/cc.ts';

// Sonicake Matribox II QME-100, manual v1.3.0, MIDI Control Information List, pp. 40–43.
// Use the documented bank layout only. The QME-100 has a separate SysEx decoder.
export const QME100_BANKS = 66;
export const QME100_SLOTS = ['A', 'B', 'C'] as const;
export const QME100_SWITCHES = {
  FX1: 48,
  FX2: 49,
  AMP: 50,
  NR: 51,
  CAB: 52,
  EQ: 53,
  MOD: 54,
  DLY: 55,
  RVB: 56,
  VOL: 57,
  tuner: 58,
} as const;
export const QME100_LEVELS = { volume: 7, quick1: 16, quick2: 18, quick3: 20 } as const;

export function isQme100Port(name: string | null | undefined): boolean {
  return /^(?:sonicake )?matribox ii(?:[: ]+matribox ii)?(?: midi(?: 1)?)?(?: \d+:\d+)?$/i.test((name ?? '').trim().replace(/\s+/g, ' '));
}

export type Qme100Command =
  | { type: 'preset'; bank: number; slot: (typeof QME100_SLOTS)[number] }
  | { type: 'switch'; control: keyof typeof QME100_SWITCHES; on: boolean }
  | { type: 'level'; control: keyof typeof QME100_LEVELS; value: number }
  | { type: 'tempo'; bpm: number }
  | { type: 'tap' };

/** A single Web MIDI send keeps the bank and program together, including across 42C → 43A. */
export function qme100Message(channel: number, command: Qme100Command): Uint8Array {
  const cc = (id: number, value: number) => mbControlChange(channel, id, value);
  switch (command.type) {
    case 'preset': {
      const slot = QME100_SLOTS.indexOf(command.slot);
      if (!Number.isInteger(command.bank) || command.bank < 1 || command.bank > QME100_BANKS || slot < 0) throw new RangeError('Invalid QME-100 preset');
      const index = (command.bank - 1) * QME100_SLOTS.length + slot;
      const secondBank = index >= 126;
      return Uint8Array.of(...cc(0, secondBank ? 1 : 0), 0xc0 | (channel - 1), secondBank ? index - 126 : index);
    }
    case 'switch':
      return cc(QME100_SWITCHES[command.control], mbSwitch(command.on));
    case 'level':
      if (command.value > 100) throw new RangeError('QME-100 level must be 0..100');
      return cc(QME100_LEVELS[command.control], command.value);
    case 'tempo':
      if (!Number.isInteger(command.bpm) || command.bpm < 40 || command.bpm > 250) throw new RangeError('QME-100 tempo must be 40..250');
      return Uint8Array.of(...cc(68, command.bpm >> 7), ...cc(69, command.bpm & 127));
    case 'tap':
      return cc(70, 127);
  }
}
