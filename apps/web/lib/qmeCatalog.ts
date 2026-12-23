// QME-100 algorithm.xml layout per matribox-ii-mcp-server (MIT, see THIRD_PARTY_NOTICES.md).
// Read control metadata. The manufacturer catalog stays in the browser.
import { QME100_BLOCKS, qmeEffect, type QmePreset } from '@pocket-master/core';

export type Parameter = { initial?: number; range?: { min: number; max: number; step: number }; id: number; name: string; suffix: string; menu: Map<number, string> };
export type QmeCatalog = Map<string, { name: string; controls: Parameter[] }>;
const storageKey = 'qme100.algorithm.xml';

export function qmeModel(catalog: QmeCatalog | null, block: QmePreset['chain'][number]) {
  return catalog?.get(`${block.id}:${block.algorithm}`) ?? qmeEffect(block.id, block.algorithm);
}

export function initialQmeCatalog() {
  if (typeof window === 'undefined') return null;
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) return parseQmeCatalog(saved);
  } catch {
    // Corrupt storage or a private browsing policy must not prevent editing.
  }
  const xml = process.env.NEXT_PUBLIC_QME100_CATALOG;
  try {
    return xml ? parseQmeCatalog(xml) : null;
  } catch {
    return null;
  }
}

function numberAttribute(element: Element, key: string) {
  const text = element.getAttribute(key)?.trim();
  return text ? Number(text) : Number.NaN;
}

export async function readQmeCatalog(file: File): Promise<QmeCatalog> {
  if (file.size > 8 * 1024 * 1024) throw new Error('Oversize catalog');
  const xml = await file.text();
  const catalog = parseQmeCatalog(xml);
  try {
    localStorage.setItem(storageKey, xml);
  } catch {
    // Keep the validated catalog in memory even if storage is full.
  }
  return catalog;
}

export function parseQmeCatalog(xml: string): QmeCatalog {
  if (/<!DOCTYPE/i.test(xml)) throw new Error('Unexpected document type');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Invalid XML');
  const catalog: QmeCatalog = new Map();
  for (const category of doc.documentElement.children) {
    const block = category.getAttribute('Name')?.toUpperCase();
    if (category.tagName !== 'Catalog' || !QME100_BLOCKS.some((b) => b === block)) continue;
    for (const alg of category.children) {
      const code = numberAttribute(alg, 'Code');
      const name = alg.getAttribute('Name');
      if (alg.tagName !== 'Alg' || !name || !Number.isInteger(code) || code < 0 || code > 0xffffffff) continue;
      const controls: Parameter[] = [];
      for (const knob of alg.children) {
        // ID addresses the stored value. idx is only the order in the official editor.
        const id = numberAttribute(knob, 'ID');
        const label = knob.getAttribute('Name');
        if (!['Knob', 'Switch', 'Combox'].includes(knob.tagName) || !label || !Number.isInteger(id) || id < 0 || id >= 15) continue;
        const menu = new Map<number, string>();
        for (const option of knob.children) {
          const value = numberAttribute(option, 'ID');
          const text = option.getAttribute('Name');
          if (option.tagName === 'Menu' && text && Number.isInteger(value)) menu.set(value, text);
        }
        const min = numberAttribute(knob, 'Dmin'),
          max = numberAttribute(knob, 'Dmax'),
          step = numberAttribute(knob, 'step');
        const range = knob.tagName === 'Knob' && [min, max, step].every(Number.isFinite) && max > min && step > 0 ? { min, max, step } : undefined;
        controls.push({ id, initial: numberAttribute(knob, 'default'), range, name: label, suffix: knob.getAttribute('Suffix') ?? '', menu });
      }
      catalog.set(`${block}:${code}`, { name, controls });
    }
  }
  if (!catalog.size) throw new Error('No Matribox II models found');
  return catalog;
}

export function qmeDisplayValue(control: Parameter, value: number | null | undefined) {
  if (value == null) return '—';
  const option = control.menu.get(Math.round(value));
  if (option && Math.abs(value - Math.round(value)) < 0.001) return option;
  return `${Number(value.toFixed(3))} ${control.suffix}`.trim();
}
