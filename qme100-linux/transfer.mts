// Host side of the QME-100 only. No USB discovery or file access here.
import { createHash } from 'node:crypto';
import { qmeBootIdentity, QME100_BOOT_PROFILE, qmeUpdateSequence, qmeVirtualBootloader, type QmeFault } from '../packages/core/src/qme100-bootloader.ts';
import { verifyQmeFirmware } from '../packages/core/src/qme100-firmware.ts';

export type Firmware = Awaited<ReturnType<typeof verifyQmeFirmware>>;
export type Transport = {
  exchange(frame: Uint8Array, timeoutMs: number): Promise<Uint8Array>;
  restart(frame: Uint8Array): void;
};

export function checkIdentity(reply: Uint8Array) {
  const id = qmeBootIdentity(reply);
  if (id.version !== QME100_BOOT_PROFILE.version || id.packetSize !== QME100_BOOT_PROFILE.packetSize) throw new Error('Perfil de bootloader desconhecido.');
  return id;
}

export async function transfer(image: Firmware, port: Transport, log: (line: string) => void) {
  // Only send to a port supplied by the caller, from a newly verified snapshot.
  const { bytes, sections } = await verifyQmeFirmware(image.bytes);
  const sequence = qmeUpdateSequence(bytes, sections);
  const total = sections.reduce((n, s) => n + Math.ceil(s.size / QME100_BOOT_PROFILE.packetSize), 0);
  let step = sequence.next();
  let done = 0,
    retries = 0,
    command = 0,
    section = '';
  try {
    while (!step.done) {
      const frame = step.value;
      command = frame[3]!;
      if (command === 127) {
        section = sections.find((s) => s.id === frame[4])!.label;
        log(`Seção ${section} · ${done}/${total}`);
      }
      if (command === 9) {
        if (done !== total || !sequence.next().done) throw new Error('Fim prematuro.');
        log(`Reinício solicitado · ${done}/${total}`);
        port.restart(frame);
        return { done, retries };
      }
      const reply = await port.exchange(frame, command === 1 ? 5000 : 30000);
      if (command === 1) checkIdentity(reply);
      // The generator checks full ACK/NAK frames, payloads, order and retry limit.
      step = sequence.next(reply);
      if (command === 4) {
        if (reply[4] === 126) {
          retries++;
          log(`Recusa · pacote ${done + 1}`);
        } else if (++done % 1000 === 0) log(`${section} · ${done}/${total}`);
      }
    }
    throw new Error('Transferência sem reinício.');
  } catch (error) {
    throw new Error(`${section || 'Identidade'} · comando 0x${command.toString(16)} · ${done}/${total} · ${error instanceof Error ? error.message : error}`);
  }
}

export async function rehearse(image: Firmware, fault?: QmeFault) {
  const mock = qmeVirtualBootloader(image.bytes, image.sections, undefined, fault);
  const digest = createHash('sha256');
  const result = await transfer(
    image,
    {
      async exchange(frame) {
        digest.update(frame);
        const answer = mock.receive(frame);
        if (!answer) throw new Error('Sem resposta do receptor virtual.');
        return answer;
      },
      restart(frame) {
        digest.update(frame);
        mock.receive(frame);
      },
    },
    () => {},
  );
  if (mock.status().phase !== 'complete' || result.done !== 30264) throw new Error('Ensaio incompleto.');
  // Reference obtained from the official 1.3.1 editor without injected failures.
  if (!fault && digest.digest('hex') !== 'a4f011899d49af637f6db8e37e9b1c0a309137d1f1f52f4425cf99f78c01a4bb') throw new Error('Sequência diverge do editor oficial.');
  return result;
}
