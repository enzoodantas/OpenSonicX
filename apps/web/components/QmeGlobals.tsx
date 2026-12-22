'use client';

import { useState } from 'react';
import { QME_GLOBALS, qmeGlobalKeys, type QmeGlobalKey, type QmeGlobals as Settings } from '@pocket-master/core';
import type { useQmeLibrary } from '@/lib/useQmeLibrary';
import { Dialog } from './Dialog';
import { useI18n } from './I18n';

export function QmeGlobals({ library }: { library: ReturnType<typeof useQmeLibrary> }) {
  const { lang, t } = useI18n();
  const pt = lang === 'pt';
  const [open, setOpen] = useState(false);
  const [original, setOriginal] = useState<Settings | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [state, setState] = useState<'reading' | 'applying' | 'ready' | 'saved' | 'error'>('ready');
  const busy = state === 'reading' || state === 'applying';
  const title = pt ? 'Configurações globais' : 'Global settings';
  const unavailable = library.reading
    ? pt
      ? 'Aguarde o fim da leitura ou cancele a leitura dos presets.'
      : 'Finish or cancel the preset scan first.'
    : library.firmware !== '1.3.0'
      ? pt
        ? 'Requer firmware 1.3.0.'
        : 'Requires firmware 1.3.0.'
      : undefined;
  const changed = qmeGlobalKeys.filter((key) => draft?.[key] !== original?.[key]);
  const options = [t('block.off'), t('block.on')];
  const signal = pt ? ['Direto', 'Com efeitos'] : ['Dry', 'Processed'];

  async function sync(apply: boolean) {
    if (busy) return;
    setOpen(true);
    setState(apply ? 'applying' : 'reading');
    try {
      const result = await library.globals(apply && original && draft ? { original, draft } : undefined);
      setOriginal(result);
      setDraft(result);
      setState(apply ? 'saved' : 'ready');
    } catch {
      setState('error');
    }
  }
  function field(key: QmeGlobalKey, label: string, choices?: string[]) {
    if (!draft) return null;
    const { min, max, step } = QME_GLOBALS[key];
    const value = draft[key];
    function edit(next: number) {
      setDraft((prev) => prev && { ...prev, [key]: next });
      setState('ready');
    }
    return (
      <label htmlFor={`qme-global-${key}`} data-changed={changed.includes(key)}>
        {label}
        {choices ? (
          <select id={`qme-global-${key}`} value={value} onChange={(event) => edit(Number(event.target.value))}>
            {choices.map((name, index) => (
              <option key={name} value={index}>
                {name}
              </option>
            ))}
          </select>
        ) : (
          <input id={`qme-global-${key}`} type="number" min={min} max={max} step={step} required value={Number.isFinite(value) ? value : ''} onChange={(event) => edit(event.target.valueAsNumber)} />
        )}
      </label>
    );
  }
  return (
    <>
      <button type="button" className="qme-global-open" title={unavailable} disabled={!!unavailable} onClick={() => void sync(false)}>
        <span aria-hidden="true">⚙ </span>
        {title}
      </button>
      <Dialog open={open} locked={busy} title={title} onClose={() => setOpen(false)}>
        <form
          className="qme-global-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (changed.length && state !== 'error') void sync(true);
          }}
        >
          <p>{pt ? 'Esses ajustes afetam todos os presets. Aplique as alterações para ouvi-las na pedaleira.' : 'These settings affect all presets. Apply your changes to hear them on the pedal.'}</p>
          {draft && (
            <fieldset disabled={busy || state === 'error'}>
              <h3>{pt ? 'Entrada e saída' : 'Input and output'}</h3>
              <div className="qme-global-fields">
                {field('inputMode', pt ? 'Entrada' : 'Input', ['A.GT', 'E.GT', 'Line'])}
                {field('inputLevel', pt ? 'Nível de entrada (dB)' : 'Input level (dB)')}
                {field('noCabL', 'No CAB · L', options)}
                {field('noCabR', 'No CAB · R', options)}
              </div>
              <h3>{pt ? 'Áudio USB' : 'USB audio'}</h3>
              <div className="qme-global-fields">
                {field('recLevel', pt ? 'Gravação (dB)' : 'Record (dB)')}
                {field('monitor', 'Monitor (dB)')}
                {field('recL', 'USB · L', signal)}
                {field('recR', 'USB · R', signal)}
                {field('aux', 'AUX → USB', options)}
              </div>
              <h3>{pt ? 'Equalizador global' : 'Global EQ'}</h3>
              <div className="qme-global-fields">
                {field('eqOn', 'EQ', options)}
                {field('level', pt ? 'Nível' : 'Level')}
                {field('lowCut', 'Low Cut (Hz)')}
                {field('highCut', 'High Cut (Hz)')}
              </div>
              <p>{pt ? 'Para desligar os cortes, use 19 no Low Cut e 20001 no High Cut.' : 'Set Low Cut to 19 or High Cut to 20001 to disable that filter.'}</p>
              {([1, 2, 3, 4] as const).map((i) => (
                <div className="qme-global-band" key={i}>
                  {field(`freq${i}`, `${pt ? 'Banda' : 'Band'} ${i} · Hz`)}
                  {field(`q${i}`, `Q ${i}`)}
                  {field(`gain${i}`, `${pt ? 'Ganho' : 'Gain'} ${i} · dB`)}
                </div>
              ))}
            </fieldset>
          )}
          {state === 'error' && (
            <p role="alert">
              {pt
                ? 'Falha na comunicação ou ajuste alterado na pedaleira. Algumas mudanças podem ter sido aplicadas. Releia os valores antes de continuar.'
                : 'Connection error or settings changed on the pedal. Some changes may have been applied. Read again before continuing.'}
            </p>
          )}
          <div className="qme-global-actions">
            <p role="status">{busy ? (pt ? 'Aguarde…' : 'Working…') : state === 'saved' ? (pt ? 'Confirmado pela pedaleira' : 'Confirmed by pedal') : ''}</p>
            <button type="button" disabled={busy} onClick={() => setOpen(false)}>
              {pt ? 'Fechar' : 'Close'}
            </button>
            <button type="button" disabled={busy} onClick={() => void sync(false)}>
              {pt ? 'Reler' : 'Refresh'}
            </button>
            <button type="submit" className="qme-load" disabled={busy || state === 'error' || !changed.length}>
              {pt ? 'Aplicar' : 'Apply'}
              {changed.length > 0 && ` (${changed.length})`}
            </button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
