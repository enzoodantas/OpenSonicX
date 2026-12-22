// Local single-file edition for a Linux machine with Chrome and no development server.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const result = await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: ['apps/web/scripts/qme100-portable.tsx'],
  tsconfig: 'apps/web/tsconfig.json',
  // Opt in only for a personal build. Do not distribute the manufacturer's XML.
  define: { __QME_CATALOG__: JSON.stringify(process.env.QME_CATALOG ? readFileSync(process.env.QME_CATALOG, 'utf8') : '') },
  bundle: true,
  minify: true,
  jsx: 'automatic',
  platform: 'browser',
  write: false,
});
const js = result.outputFiles[0]!.text.replaceAll(/<\/script/gi, '<\\/script');
const css = ['globals', 'workstation', 'hardware', 'qme100'].map((name) => read(`apps/web/app/${name}.css`)).join('\n');
const notices = ['LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md', 'node_modules/react/LICENSE', 'node_modules/react-dom/LICENSE', 'node_modules/scheduler/LICENSE']
  .map(read)
  .join('\n')
  .replaceAll('-->', '-- >');
mkdirSync(new URL('dist/', root), { recursive: true });
writeFileSync(
  new URL('dist/Matribox-II.html', root),
  `<!doctype html><html lang="pt-BR" data-theme="dark">
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>OpenSonicX · Matribox II</title><style>${css}</style><div id="root"></div>
<script>${js}</script><!--\n${notices}\n--></html>`,
);
