'use client';

import { useRef, useState } from 'react';
import { QME100_COUNT, qmeEffect, qmeLabel, qmePrst, type QmePreset, type QmeSwitch } from '@pocket-master/core';
import { downloadJson, downloadText } from '@/lib/backupStore';
import type { useQmeLibrary } from '@/lib/useQmeLibrary';
import { useI18n } from './I18n';
import { readQmeCatalog, type QmeCatalog } from '@/lib/qmeCatalog';
import { QmeParameters } from './QmeParameters';
import { ModuleIcon } from './ModuleIcon';

type Library = ReturnType<typeof useQmeLibrary>;

export function QmeLibrary({ library, selected, select, load }: { load: (slot: number, direct: boolean) => void; library: Library; selected: number; select: (slot: number | null) => void }) {
  const { t, lang } = useI18n();
  const [direct, setDirect] = useState(false);
  const [search, setSearch] = useState('');
  const { presets, reading, failed, stop, scan } = library;
  const full = presets.length === QME100_COUNT;
  const query = search.toLowerCase().trim();
  const matches = presets.filter((p) => `${qmeLabel(p.slot)} ${p.name}`.toLowerCase().includes(query));
  function backup() {
    const entries = presets.map((p) => ({ slot: qmeLabel(p.slot), name: p.name, prst: btoa(String.fromCharCode(...qmePrst(p))) }));
    downloadJson({ format: 'QME-100/prst-base64', version: 1, presets: entries }, 'Matribox-II-198.json');
  }
  return (
    <aside className="qme-library">
      <div className="qme-row">
        <h2>Presets</h2>
        <code>
          {presets.length} / {QME100_COUNT}
        </code>
      </div>
      <progress value={presets.length} max={QME100_COUNT} aria-label={t('qme.progress')} />
      <div className="qme-row">
        <button
          type="button"
          onClick={
            reading
              ? stop
              : () => {
                  if (full && library.drafts.size && !window.confirm(lang === 'pt' ? 'Ler novamente descarta os rascunhos locais. Continuar?' : 'Discard local drafts and scan again?')) return;
                  if (full) select(null);
                  void scan(full ? 0 : presets.length);
                }
          }
        >
          {t(reading ? 'action.cancel' : full ? 'qme.rescan' : 'qme.resume')}
        </button>
        {full && (
          <button type="button" onClick={backup} title={t('qme.backup')}>
            Backup ↓
          </button>
        )}
      </div>
      {failed !== null && <p role="alert">{t('qme.failed', { slot: qmeLabel(failed) })}</p>}
      <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t('qme.search')} placeholder={t('qme.search')} />
      <div className="qme-shortcut">
        <p>{t(reading ? 'qme.progress' : 'qme.shortcut')}</p>
        <label>
          <input type="checkbox" checked={direct} onChange={(e) => setDirect(e.target.checked)} />
          {t('qme.direct')}
        </label>
        {direct && <p>{t('qme.warning')}</p>}
      </div>
      <div className="qme-list">
        {matches.map((p) => (
          <button
            key={p.slot}
            type="button"
            aria-current={p.slot === selected}
            onClick={() => select(p.slot)}
            onDoubleClick={() => {
              if (!reading) load(p.slot, direct);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.repeat && !reading) {
                event.preventDefault();
                select(p.slot);
                load(p.slot, direct);
              }
            }}
          >
            <code>
              {qmeLabel(p.slot)}
              {library.drafts.has(p) && ' •'}
            </code>
            <span>{p.name || '—'}</span>
          </button>
        ))}
        {!matches.length && <p>{t(reading ? 'qme.progress' : 'qme.noMatches')}</p>}
      </div>
    </aside>
  );
}

const icons: Record<string, string> = { SND: 'fxsnd', RTN: 'fxrtn' };
const colors: Record<string, string> = {
  FX1: '#e8944a',
  FX2: '#e86786',
  AMP: '#f7b844',
  SND: '#a98adb',
  RTN: '#a98adb',
  NR: '#63caac',
  CAB: '#f49d60',
  EQ: '#6ca1fa',
  MOD: '#b390f7',
  DLY: '#65c5eb',
  RVB: '#64cba9',
  VOL: '#b2bbc9',
};

export function StoredChain({
  library,
  preset,
  load,
  canLoad,
  switches,
  bundled = null,
}: {
  library: Library;
  switches?: Partial<Record<QmeSwitch, boolean>>;
  bundled?: QmeCatalog | null;
  preset: QmePreset;
  load: () => void;
  canLoad: boolean;
}) {
  const { t } = useI18n();
  const [block, setBlock] = useState('AMP');
  const [catalog, setCatalog] = useState<QmeCatalog | null>(bundled);
  const [invalid, setInvalid] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  async function openCatalog(file: File) {
    try {
      setCatalog(await readQmeCatalog(file));
      setInvalid(false);
    } catch {
      setInvalid(true);
    }
  }
  const selected = preset.chain.find((b) => b.id === block)!;
  const selectedEnabled = switches?.[selected.id] ?? selected.enabled;
  const model = catalog?.get(`${selected.id}:${selected.algorithm}`) ?? qmeEffect(selected.id, selected.algorithm);
  const label = qmeLabel(preset.slot);
  function saveFile() {
    const name = preset.name.replace(/[^\p{L}\p{N} _-]/gu, '_');
    downloadText(qmePrst(preset), `${label}-${name}.prst`, 'application/octet-stream');
  }
  return (
    <section className="qme-saved">
      <div className="qme-row">
        <div>
          <small>{library.drafts.has(preset) ? t('qme.draft') : t('qme.stored')}</small>
          <h2>
            <code>{label}</code> {preset.name || '—'}
          </h2>
        </div>
        <div className="qme-row">
          <button type="button" onClick={saveFile}>
            {t('act.exportPreset')} ↓
          </button>
          <button type="button" className="qme-load" disabled={!canLoad} onClick={load}>
            {t('qme.load')}
          </button>
        </div>
      </div>
      <div className="qme-chain">
        {preset.chain.map((b) => {
          const live = switches?.[b.id];
          const enabled = live ?? b.enabled;
          return (
            <button
              key={b.id}
              type="button"
              aria-pressed={b.id === block}
              className={enabled ? 'enabled' : ''}
              data-live={live !== undefined}
              aria-label={`${b.id} ${t(enabled ? 'block.on' : 'block.off')}`}
              onClick={() => setBlock(b.id)}
            >
              <span style={{ color: colors[b.id] }}>
                <ModuleIcon blockKey={icons[b.id] ?? b.id.toLowerCase()} size={35} />
              </span>
              {b.id}
            </button>
          );
        })}
      </div>
      <div className="qme-row qme-detail">
        <b>
          {switches?.[selected.id] !== undefined && `${t('qme.live')} · `}
          {selected.id} · {t(selectedEnabled ? 'block.on' : 'block.off')}
        </b>
        <code>
          {model?.name ?? t('qme.algorithm')} · 0x{selected.algorithm.toString(16).padStart(8, '0').toUpperCase()}
        </code>
        <input
          hidden
          ref={picker}
          type="file"
          accept=".xml"
          aria-label="algorithm.xml"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void openCatalog(file);
            e.target.value = '';
          }}
        />
        <button type="button" title={t('qme.catalogHelp')} onClick={() => picker.current?.click()}>
          {t('qme.catalog')}
          {catalog && ` · ${catalog.size}`}
        </button>
      </div>
      {invalid && <p role="alert">{t('qme.catalogError')}</p>}
      {model?.controls.length || library.drafts.has(preset) ? (
        <QmeParameters key={preset.slot} library={library} preset={preset} selected={selected} controls={model?.controls ?? []} />
      ) : (
        <p>{catalog ? t('block.noParams') : t('qme.catalogHelp')}</p>
      )}
    </section>
  );
}
