import { setTimeout as sleep } from 'node:timers/promises';
import { discover, openMidi, type Device } from './linux-midi.mts';
import { checkIdentity, type Transport } from './transfer.mts';

export async function reconnect(previous: Device, mode: Device['mode']) {
  const until = performance.now() + 45000;
  while (performance.now() < until) {
    await sleep(250);
    const device = discover();
    if (!device) continue;
    if (device.usb !== previous.usb) throw new Error('A porta física da pedaleira mudou.');
    if (device.mode === mode && device.address !== previous.address) {
      await sleep(1500);
      return device;
    }
  }
  throw new Error('A pedaleira não reapareceu na porta USB esperada.');
}

export async function enterBoot(device: Device) {
  if (device.mode !== 'app') throw new Error('Modo inicial inválido.');
  const midi = openMidi(device);
  try {
    midi.check();
    // Editor record 0x2000, no payload. Give ALSA time to drain before close.
    midi.send(Buffer.from('f021257e47502d3212040000000000020000000000f7', 'hex'));
    await sleep(400);
  } finally {
    midi.close();
  }
}

export function bootPort(device: Device) {
  if (device.mode !== 'boot') throw new Error('Exige USB 84ef:0281.');
  const midi = openMidi(device);
  let accepted = 0;
  const transport: Transport = {
    async exchange(frame, timeout) {
      const response = await midi.request(frame, (msg) => msg, timeout);
      // Report control responses without exposing firmware bytes or MCU IDs.
      if (frame[3] === 7) {
        console.log('MCU · tamanho da resposta', response.length);
      } else if (frame[3] !== 1) {
        const code = response[3];
        const status = response[4];
        if (frame[3] !== 4 || code !== 3 || status !== 127 || response.length !== 6 || !accepted) {
          console.log('USB · comando', frame[3], '· resposta', code, '· estado', status, '· bytes', response.length);
        }
        if (frame[3] === 4 && code === 3 && status === 127) accepted++;
      }
      return response;
    },
    restart(frame) {
      midi.check();
      midi.send(frame);
    },
  };
  return { transport, close: midi.close };
}

// A rehearsal on physical hardware uses two fixed commands, never a firmware section.
export async function roundTrip(port: Transport) {
  const identity = checkIdentity(await port.exchange(Buffer.from('f07e4801f7', 'hex'), 5000));
  port.restart(Buffer.from('f07e4809f7', 'hex'));
  return identity;
}
