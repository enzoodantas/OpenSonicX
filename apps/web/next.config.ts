import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

// GitHub Pages serves the site under /<repository>: NEXT_BASE_PATH sets that prefix (empty elsewhere),
// and NEXT_PUBLIC_BASE_PATH hands it to code that builds URLs itself (the conversion worker).
const basePath = process.env.NEXT_BASE_PATH ?? '';

// Personal dev servers can use the same local catalog as build:qme100.
// Keep it out of production builds, including static exports for GitHub Pages.
function devCatalog() {
  if (process.env.NODE_ENV !== 'development' || !process.env.QME_CATALOG) return '';
  try {
    return readFileSync(process.env.QME_CATALOG, 'utf8');
  } catch {
    console.warn('QME_CATALOG could not be read. Open algorithm.xml in the Matribox II panel.');
    return '';
  }
}

const config: NextConfig = {
  basePath,
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
    NEXT_PUBLIC_QME100_CATALOG: devCatalog(),
    // The problem report names the version; package.json is its source of truth.
    NEXT_PUBLIC_APP_VERSION: (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version,
  },
  transpilePackages: ['@pocket-master/core'],
  reactStrictMode: true,
  // Self-contained server for the container image; NEXT_OUTPUT=export builds the static files
  // the desktop app (apps/desktop) serves instead.
  output: process.env.NEXT_OUTPUT === 'export' ? 'export' : 'standalone',
  // The editor has no images to optimise, so Next never loads sharp (removed from the image in the Dockerfile).
  images: { unoptimized: true },
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  // No AGENTS.md written by `next dev`: assistant instructions are not part of the published source.
  agentRules: false,
};

export default config;
