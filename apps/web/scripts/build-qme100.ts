// Local single-file edition for a Linux machine with Chrome and no development server.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const worker = await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: ['apps/web/lib/convert.worker.ts'],
  bundle: true,
  format: 'esm',
  minify: true,
  target: 'es2022',
  write: false,
});
const tube = readFileSync(new URL('apps/web/public/amp-tube.png', root));
const result = await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: ['apps/web/scripts/qme100-portable.tsx'],
  tsconfig: 'apps/web/tsconfig.json',
  // Opt in only for a personal build. Do not distribute the manufacturer's XML.
  define: {
    'process.env.NEXT_PUBLIC_AMP_TUBE_SRC': JSON.stringify(`data:image/png;base64,${tube.toString('base64')}`),
    'process.env.NEXT_PUBLIC_CONVERT_WORKER_SRC': JSON.stringify(`data:text/javascript;base64,${Buffer.from(worker.outputFiles[0]!.contents).toString('base64')}`),
    'process.env.NODE_ENV': '"production"',
    'process.env': '{}',
    'process.env.NEXT_PUBLIC_QME100_CATALOG': JSON.stringify(process.env.QME_CATALOG ? readFileSync(process.env.QME_CATALOG, 'utf8') : ''),
  },
  bundle: true,
  minify: true,
  jsx: 'automatic',
  platform: 'browser',
  write: false,
});
const js = result.outputFiles[0]!.text.replaceAll(/<\/script/gi, '<\\/script');
const css = ['globals', 'matribox', 'workstation', 'hardware', 'eq', 'viz', 'midi', 'qme100', 'phone'].map((name) => read(`apps/web/app/${name}.css`)).join('\n');
const notices = ['LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md', 'node_modules/react/LICENSE', 'node_modules/react-dom/LICENSE', 'node_modules/scheduler/LICENSE']
  .map(read)
  .join('\n')
  .replaceAll('-->', '-- >');
mkdirSync(new URL('dist/', root), { recursive: true });
writeFileSync(
  new URL('dist/Matribox-II.html', root),
  `<!doctype html><html lang="pt-BR" data-theme="dark">
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>OpenSonicX · Matribox II / II Pro</title><style>${css}</style><div id="root"></div>
<script>${js}</script><!--\n${notices}\n--></html>`,
);
