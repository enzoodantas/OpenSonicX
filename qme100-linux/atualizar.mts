// Linux CLI only. Never imported by the browser or the portable editor.
import { setTimeout as sleep } from 'node:timers/promises';
import { verifyQmeFirmware, QME130_SIZE } from '../packages/core/src/qme100-firmware.ts';
import { inspect, prepare, load } from './check.mts';
import { bootPort, enterBoot, reconnect, roundTrip } from './connection.mts';
import { transfer, rehearse } from './transfer.mts';

async function main() {
  const [mode, image, backup, ...args] = process.argv.slice(2);
  if (!image) throw new Error('Uso · node qme100-linux/atualizar.mts ensaio arquivo.bin  ou  ciclo arquivo.bin backup.json');
  if (mode === 'ensaio' && !backup && !args.length) {
    const firmware = await verifyQmeFirmware(load(image, QME130_SIZE));
    console.log('Ensaio offline · sequência oficial', await rehearse(firmware));
    console.log('Ensaio offline · uma recusa na virada do contador', await rehearse(firmware, { packet: 129, action: 'nak' }));
    return;
  }
  const write = mode === 'instalar' && args.length === 2 && args[0]?.endsWith('.json') && args[1] === '--aceito-risco-de-perda-e-falha';
  if (!backup || (!write && (mode !== 'ciclo' || args.length))) throw new Error('Opções inválidas. Consulte a documentação antes de continuar.');
  const state = await prepare(image, backup, write ? args[0] : undefined);
  if (state.version !== '1.2.1') throw new Error('Apenas a origem 1.2.1 foi avaliada.');
  await rehearse(state.firmware);
  console.log('Ensaio concluído. Aguardando a troca da porta USB.');
  await enterBoot(state.device);
  const boot = await reconnect(state.device, 'boot');
  const port = bootPort(boot);
  try {
    if (write) {
      console.log('Gravação experimental. Mantenha a alimentação e o cabo USB conectados.');
      try {
        await transfer(state.firmware, port.transport, console.log);
      } catch (error) {
        console.error('Transferência interrompida. Não desligue a unidade. Não será enviado reinício nem retomada automática.');
        throw error;
      }
    } else {
      console.log('Ciclo de identidade sem gravação', await roundTrip(port.transport));
    }
    await sleep(200);
  } finally {
    port.close();
  }
  const app = await reconnect(boot, 'app');
  const after = await inspect(state.backup, undefined, app.usb);
  if (after.version !== (write ? '1.3.0' : state.version)) throw new Error('Versão após reinício diferente da esperada.');
  if (after.differences) throw new Error('Há presets diferentes após o reinício. Preserve o backup anterior.');
  console.log(write ? 'Versão 1.3.0 e 198 presets verificados. Recalibre em GLOBAL → EXP Calibrate.' : 'Ciclo concluído sem gravação. Versão e 198 presets conferidos.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
