// Offline diagnostic. Never opens a MIDI or USB device.
import { readFileSync, statSync } from 'node:fs';
import { compareQmeTrace, simulateQmeUpdate } from '../packages/core/src/qme100-bootloader.ts';
import { QME130_SIZE, verifyQmeFirmware } from '../packages/core/src/qme100-firmware.ts';

function read(path: string, limit: number) {
  const stat = statSync(path);
  if (!stat.isFile() || !stat.size || stat.size > limit) throw new Error('Arquivo inválido ou grande demais.');
  return readFileSync(path);
}

const [file, capture, ...extra] = process.argv.slice(2);
if (!file || extra.length || file === '--help') {
  console.log('node qme100-linux/firmware.mts QME-100_FW_USB_V1.3.0.bin [conversa.syx]');
  console.log('Sem captura, simula as quatro seções localmente. Com captura, compara as duas direções em ordem cronológica.');
  if (file !== '--help') process.exitCode = 2;
} else {
  try {
    const input = read(file, QME130_SIZE);
    if (capture) {
      const { bytes, sections } = await verifyQmeFirmware(input);
      const result = compareQmeTrace(bytes, sections, read(capture, 128 * 1024 * 1024));
      console.log('A captura coincide com o modelo de transferência da QME-100.', result);
    } else {
      const result = await simulateQmeUpdate(input);
      console.log('QME-100 · 1.3.0 · SHA-256', result.sha256);
      console.table(result.sections.map(({ label, size, packets, crc }) => ({ seção: label, bytes: size, pacotes: packets, CRC16: crc.toString(16).padStart(4, '0') })));
      console.log(`Simulação concluída com ${result.packets} pacotes de ${result.packetSize} bytes. Nenhuma comunicação USB.`);
    }
  } catch (error) {
    console.error('Falha na verificação.', error instanceof Error ? error.message : '');
    process.exitCode = 1;
  }
}
