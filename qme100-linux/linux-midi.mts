// Native ALSA raw MIDI. Open just one Matribox II discovered through sysfs.
// Never infer the hardware mode from a MIDI port name or ALSA card number.
import { closeSync, constants, fstatSync, openSync, readFileSync, readSync, readdirSync, realpathSync, writeSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export type Device = { node: string; usb: string; address: string; mode: 'app' | 'boot' };
const read = (path: string) => readFileSync(path, 'utf8').trim();

export function discover(): Device | null {
  if (process.platform !== 'linux') throw new Error('Linux necessário.');
  const found: Device[] = [];
  for (const name of readdirSync('/sys/class/sound')) {
    if (!/^midiC\d+D\d+$/.test(name)) continue;
    try {
      const usb = dirname(realpathSync(`/sys/class/sound/${name}/device/device`));
      if (read(`${usb}/idVendor`) !== '84ef') continue;
      const pid = read(`${usb}/idProduct`);
      if (pid !== '0280' && pid !== '0281') continue;
      found.push({ node: `/dev/snd/${name}`, usb, address: read(`${usb}/devnum`), mode: pid === '0280' ? 'app' : 'boot' });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
  }
  if (found.length > 1) throw new Error('Mais de uma porta QME-100. Deixe apenas uma unidade conectada.');
  return found[0] ?? null;
}

export function decoder() {
  let frame: number[] = [];
  return {
    pending: () => frame.length !== 0,
    push(bytes: Uint8Array) {
      const messages: Uint8Array[] = [];
      for (const b of bytes) {
        if (b >= 0xf8) continue; // real-time MIDI may be embedded in SysEx
        if (!frame.length && b !== 0xf0) continue;
        if (frame.length && b >= 0x80 && b !== 0xf7) throw new Error('SysEx interrompido.');
        frame.push(b);
        if (frame.length > 518) throw new Error('SysEx excedeu o tamanho máximo.');
        if (b === 0xf7) {
          messages.push(Uint8Array.from(frame));
          frame = [];
        }
      }
      return messages;
    },
  };
}

export function openMidi(device: Device) {
  const fd = openSync(device.node, constants.O_RDWR | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  const check = () => {
    const now = discover();
    if (!now || now.usb !== device.usb || now.address !== device.address || now.node !== device.node || now.mode !== device.mode) throw new Error('A conexão da QME-100 mudou.');
  };
  try {
    if (!fstatSync(fd).isCharacterDevice()) throw new Error('Porta inválida.');
    check();
  } catch (e) {
    closeSync(fd);
    throw e;
  }
  const buffer = Buffer.alloc(4096);
  function readBytes() {
    try {
      const n = readSync(fd, buffer, 0, buffer.length, null);
      if (!n) throw new Error('MIDI desconectado.');
      return buffer.subarray(0, n);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'EAGAIN') return buffer.subarray(0, 0);
      throw err;
    }
  }
  return { check, ...exchangeIO(readBytes, (frame) => writeSync(fd, frame)), close: () => closeSync(fd) };
}

export function exchangeIO(readBytes: () => Uint8Array, write: (frame: Uint8Array) => number) {
  const parser = decoder();
  const poll = () => parser.push(readBytes());
  function send(frame: Uint8Array) {
    if (poll().length || parser.pending()) throw new Error('Dados SysEx pendentes antes do envio.');
    if (write(frame) !== frame.length) throw new Error('Envio MIDI parcial.');
  }
  async function request<T>(frame: Uint8Array, parse: (msg: Uint8Array) => T | null, timeoutMs: number) {
    send(frame);
    const end = performance.now() + timeoutMs;
    while (performance.now() < end) {
      const messages = poll();
      for (const [i, msg] of messages.entries()) {
        const result = parse(msg);
        if (result !== null) {
          if (i + 1 !== messages.length || parser.pending()) throw new Error('Resposta MIDI excedente.');
          return result;
        }
      }
      await sleep(1);
    }
    throw new Error('Tempo de resposta MIDI esgotado.');
  }
  return { request, send };
}
