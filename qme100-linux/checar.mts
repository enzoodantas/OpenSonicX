import { prepare } from './check.mts';

try {
  const [image, backup, output, ...rest] = process.argv.slice(2);
  if (!image || !backup || rest.length) throw new Error('Uso · node qme100-linux/checar.mts firmware.bin backup.json [nova-copia.json]');
  await prepare(image, backup, output);
  console.log('Imagem e presets conferidos. Nenhuma gravação na QME-100.');
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
}
