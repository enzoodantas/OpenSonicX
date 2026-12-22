import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { verifyQmeBackup, verifyQmeFirmware, QME130_SIZE } from '../packages/core/src/qme100-firmware.ts';
import { qmePages, qmeVersionRequest, qmeVersionPages, qmeReadRequest, qmeLabel, qmePrst, QME100_COUNT, type QmePreset } from '../packages/core/src/qme100-preset.ts';
import { discover, openMidi } from './linux-midi.mts';

export function load(path: string, limit: number) {
  const s = statSync(path);
  if (!s.isFile() || !s.size || s.size > limit) throw new Error('Arquivo inválido ou grande demais.');
  return readFileSync(path);
}

// QME-100 catalog codes. A preset references a slot, not the stored waveform.
export function externalSlots(presets: readonly QmePreset[]) {
  const refs = new Set<string>();
  for (const { chain } of presets) {
    for (const { id, algorithm } of chain) {
      const ir = algorithm - 0x0a100000;
      const clone = algorithm - 0x0f000000;
      if (id === 'CAB' && ir >= 0 && ir < 15) refs.add(`IR ${ir + 1}`);
      if (id === 'FX1' && clone >= 0 && clone < 5) refs.add(`FX1 Clone ${clone + 1}`);
      if ((id === 'FX2' || id === 'AMP') && clone >= 5 && clone < 10) refs.add(`FX2/AMP Clone ${clone - 4}`);
    }
  }
  return [...refs];
}

export async function inspect(backup: string, output?: string, expectedUsb?: string) {
  const device = discover();
  if (device?.mode !== 'app' || (expectedUsb && device.usb !== expectedUsb)) throw new Error('QME-100 ausente ou fora do modo normal.');
  const port = openMidi(device);
  const presets: QmePreset[] = [];
  let version: string;
  try {
    version = await port.request(qmeVersionRequest(), qmeVersionPages(), 3000);
    console.log('QME-100 ·', device.node, '· firmware', version);
    for (let i = 0; i < QME100_COUNT; i++) {
      await sleep(12);
      const preset = await port.request(qmeReadRequest(i), qmePages(i), 2200);
      presets.push(preset);
      if (presets.length % 33 === 0) console.log(`Leitura · ${presets.length}/${QME100_COUNT}`);
    }
    port.check();
  } finally {
    port.close();
  }
  const differences = verifyQmeBackup(backup, presets);
  console.log('Presets com diferenças de nome, ordem ou blocos ·', differences);
  console.log('Referências a IR/Clone nos presets ·', externalSlots(presets).join(', ') || 'nenhuma identificada');
  if (output) {
    const json = JSON.stringify({
      format: 'QME-100/prst-base64',
      version: 1,
      presets: presets.map((p) => ({ slot: qmeLabel(p.slot), name: p.name, prst: Buffer.from(qmePrst(p)).toString('base64') })),
    });
    if (verifyQmeBackup(json, presets)) throw new Error('Falha na nova cópia.');
    writeFileSync(output, json, { flag: 'wx', mode: 0o600, flush: true });
    if (load(output, 512000).toString('utf8') !== json) throw new Error('A cópia salva não confere.');
    console.log('Cópia de 198 presets criada em', output);
  }
  return { device, version, differences };
}

export async function prepare(image: string, saved: string, output?: string) {
  const firmware = await verifyQmeFirmware(load(image, QME130_SIZE));
  const backup = load(saved, 512000).toString('utf8');
  const state = await inspect(backup, output);
  if (state.differences) throw new Error('A cópia de referência diverge da pedaleira.');
  return { ...state, firmware, backup };
}
