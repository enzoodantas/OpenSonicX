'use client';

import { useEffect, useRef, useState } from 'react';
import { QME100_COUNT, qmeLabel, qmePrst, type QmePreset, type QmeSwitch } from '@pocket-master/core';
import { downloadJson, downloadText } from '@/lib/backupStore';
import type { useQmeLibrary } from '@/lib/useQmeLibrary';
import { useI18n } from './I18n';
import { qmeModel, readQmeCatalog, type QmeCatalog } from '@/lib/qmeCatalog';
import { ModelPicker } from './QmeModelPicker';
import { QmeRename } from './QmeRename';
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
  catalog,
  onCatalog,
}: {
  library: Library;
  switches?: Partial<Record<QmeSwitch, boolean>>;
  catalog: QmeCatalog | null;
  onCatalog: (catalog: QmeCatalog) => void;
  preset: QmePreset;
  load: () => void;
  canLoad: boolean;
}) {
  const { t } = useI18n();
  const [renaming, setRenaming] = useState<QmePreset | null>(null);
  const [renamed, setRenamed] = useState<QmePreset | null>(null);
  const [block, setBlock] = useState('AMP');
  const [invalid, setInvalid] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // A hardware recall while the dialog is open must not carry the name into another slot.
    if (renaming && renaming !== preset) setRenaming(null);
  }, [renaming, preset]);

  async function openCatalog(file: File) {
    try {
      onCatalog(await readQmeCatalog(file));
      setInvalid(false);
    } catch {
      setInvalid(true);
    }
  }
  const selected = preset.chain.find((b) => b.id === block)!;
  const selectedEnabled = switches?.[selected.id] ?? selected.enabled;
  const model = qmeModel(catalog, selected);
  const code = `0x${selected.algorithm.toString(16).padStart(8, '0').toUpperCase()}`;
  const label = qmeLabel(preset.slot);
  function saveFile(copy: QmePreset) {
    const name = copy.name.replace(/[^\p{L}\p{N} _-]/gu, '_');
    downloadText(qmePrst(copy), `${label}-${name}.prst`, 'application/octet-stream');
  }
  return (
    <section className="qme-saved">
      <div className="qme-row">
        <div>
          <small role="status">{library.drafts.has(preset) ? t('qme.draft') : renamed === preset ? t('qme.nameVerified') : t('qme.stored')}</small>
          <h2>
            <code>{label}</code> {preset.name || '—'}
          </h2>
        </div>
        <div className="qme-row">
          <button type="button" aria-haspopup="dialog" onClick={() => setRenaming(preset)}>
            {t('slots.rename')}
          </button>
          <button type="button" onClick={() => saveFile(preset)}>
            {t('act.exportPreset')} ↓
          </button>
          <button type="button" className="qme-load" disabled={!canLoad} onClick={load}>
            {t('qme.load')}
          </button>
        </div>
      </div>
      {renaming === preset && (
        <QmeRename
          library={library}
          preset={preset}
          onExport={saveFile}
          onClose={(saved) => {
            if (saved) setRenamed(saved);
            setRenaming(null);
          }}
        />
      )}
      <div className="qme-chain">
        {preset.chain.map((b) => {
          const live = switches?.[b.id];
          const enabled = live ?? b.enabled;
          const name = qmeModel(catalog, b)?.name;
          return (
            <button
              key={b.id}
              type="button"
              aria-pressed={b.id === block}
              className={enabled ? 'enabled' : ''}
              data-live={live !== undefined}
              aria-label={`${b.id} ${t(enabled ? 'block.on' : 'block.off')}`}
              aria-description={name}
              onClick={() => {
                setBlock(b.id);
                requestAnimationFrame(() => editor.current?.scrollIntoView({ block: 'nearest' }));
              }}
            >
              <span className="qme-block-icon" style={{ color: colors[b.id] }}>
                <ModuleIcon blockKey={icons[b.id] ?? b.id.toLowerCase()} size={35} />
              </span>
              {b.id}
              <span className="qme-block-name">{name ?? '—'}</span>
            </button>
          );
        })}
      </div>
      <div className="qme-editor" ref={editor}>
        <div className="qme-row qme-detail">
          <div>
            <b title={code}>
              {selected.id} · {model?.name ?? `${t('qme.algorithm')} ${code}`}
            </b>
            <span>
              {switches?.[selected.id] !== undefined && `${t('qme.live')} · `}
              {t(selectedEnabled ? 'block.on' : 'block.off')}
            </span>
          </div>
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
          <button type="button" className={catalog ? undefined : 'qme-load'} title={t('qme.catalog')} onClick={() => picker.current?.click()}>
            {catalog ? t('qme.models', { n: catalog.size }) : t('qme.catalog')}
          </button>
        </div>
        {catalog && <ModelPicker key={preset.slot + block + selected.algorithm} catalog={catalog} preset={preset} selected={selected} library={library} />}
        {invalid && <p role="alert">{t('qme.catalogError')}</p>}
        {!catalog && <p>{t('qme.catalogHelp')}</p>}
        {catalog && !model && <p>{t('qme.unknownModel')}</p>}
        {model && !model.controls.length && <p>{t('block.noParams')}</p>}
        {model?.controls.length || library.drafts.has(preset) ? (
          <QmeParameters
            key={`${preset.slot}:${preset.name}:${preset.chain.map((b) => b.algorithm).join(',')}`}
            library={library}
            preset={preset}
            selected={selected}
            controls={model?.controls ?? []}
          />
        ) : null}
      </div>
    </section>
  );
}
