// Guest only. The editor supplies all host commands. Only synthetic replies
// leave this program. A capture contains the firmware and must stay private.
import { spawn } from 'node:child_process';
import { closeSync, openSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { compareQmeTrace, qmeVirtualBootloader, type QmeFault } from '../../packages/core/src/qme100-bootloader.ts';
import { QME130_SIZE, verifyQmeFirmware } from '../../packages/core/src/qme100-firmware.ts';

const statusQuery = 'f021257e47502d3211040000000001020000000000f7';
const bootMode = 'f021257e47502d32120800000000010200000400000000000000020000f7';
const probe = 'f021257e47502d3211040000000002020000000000f7';

async function run() {
  const [image, capture, mode = 'normal', milliseconds = '4', ...extra] = process.argv.slice(2);
  const delay = Number(milliseconds);
  if (!image || !capture?.endsWith('.syx') || extra.length || !Number.isInteger(delay) || delay < 0 || delay > 1000)
    throw new Error('Uso · node pedal.mts firmware.bin captura.syx [normal|nak|silence|refuse] [0..1000]');
  if (mode !== 'normal' && mode !== 'nak' && mode !== 'refuse' && mode !== 'silence') throw new Error('Modo inválido.');
  if (process.platform !== 'linux' || readFileSync('/proc/sys/kernel/hostname', 'utf8').trim() !== 'qmelab' || readFileSync('/proc/asound/cards', 'utf8').trim() !== '--- no soundcards ---')
    throw new Error('Execute somente na máquina virtual qmelab isolada e sem placas de som.');
  const stat = statSync(image);
  if (!stat.isFile() || stat.size !== QME130_SIZE) throw new Error('Imagem inválida.');
  const { bytes, sections } = await verifyQmeFirmware(readFileSync(image));
  const fault: QmeFault | undefined = mode === 'normal' ? undefined : { packet: 129, action: mode };
  const pedal = qmeVirtualBootloader(bytes, sections, undefined, fault);
  const fd = openSync(capture, 'wx', 0o600);
  const child = spawn(fileURLToPath(new URL('./bridge', import.meta.url)), { stdio: ['pipe', 'pipe', 'inherit'] });
  let failure: Error | undefined;
  const stop = (error: Error) => {
    failure ??= error;
    child.kill();
  };
  child.on('error', stop);
  child.stdin.on('error', stop);
  let active = false;
  let injected = false;
  let deadline: NodeJS.Timeout | undefined;
  console.log(`QME-100 virtual · ${mode} · ${delay} ms`);
  try {
    for await (const line of createInterface({ input: child.stdout })) {
      if (!active && line !== 'f07e4801f7') {
        if (line === probe) console.log('Sondagem 0x2002');
        child.stdin.write(`${line === statusQuery ? bootMode : ''}\n`);
        continue;
      }
      active = true;
      if (!deadline) deadline = setTimeout(() => stop(new Error('Sem tráfego do editor por 45 s.')), 45_000);
      deadline.refresh();
      const frame = Buffer.from(line, 'hex');
      writeFileSync(fd, frame);
      const response = pedal.receive(frame);
      const { phase, done, total, refusals, injected: now } = pedal.status();
      if (frame[3] !== 4 || done % 2000 === 0 || (now && !injected)) console.log(`0x${line.slice(6, 8)} · ${done}/${total} · ${phase} · NAK ${refusals}`);
      injected = now;
      if (phase === 'complete') break;
      if (response) {
        if (delay) await pause(delay);
        writeFileSync(fd, response);
      }
      child.stdin.write(`${response ? Buffer.from(response).toString('hex') : ''}\n`);
      // Bound continuous NAK tests even if the sender has no retry limit.
      if (refusals >= 16) throw new Error('Teste encerrado após 16 recusas. Captura incompleta.');
    }
  } finally {
    clearTimeout(deadline);
    child.kill();
    closeSync(fd);
  }
  const state = pedal.status();
  console.log(state);
  if (failure) throw failure;
  if (state.phase !== 'complete') throw new Error('Captura incompleta.');
  console.log('Conversa validada com respostas virtuais.', compareQmeTrace(bytes, sections, readFileSync(capture)));
}

try {
  await run();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
