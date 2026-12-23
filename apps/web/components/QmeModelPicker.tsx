'use client';

import { useRef, useState } from 'react';
import { qmeLabel, qmePrst, type QmePreset } from '@pocket-master/core';
import type { QmeCatalog } from '@/lib/qmeCatalog';
import type { useQmeLibrary } from '@/lib/useQmeLibrary';
import { downloadText } from '@/lib/backupStore';
import { useI18n } from './I18n';

export function ModelPicker({ catalog, preset, selected, library }: { catalog: QmeCatalog; preset: QmePreset; selected: QmePreset['chain'][number]; library: ReturnType<typeof useQmeLibrary> }) {
  const pt = useI18n().lang === 'pt';
  const [code, setCode] = useState(selected.algorithm);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const prefix = selected.id + ':';
  const models = [...catalog].filter(([key]) => key.startsWith(prefix));
  const model = catalog.get(prefix + code);
  const dirty = library.drafts.has(preset);
  const active = library.live.slot === preset.slot;
  const ready = active && !library.reading && library.firmware === '1.3.0' && !dirty;
  async function apply() {
    if (!ready || !model || code === selected.algorithm || lock.current) return;
    if (
      !window.confirm(
        pt
          ? `Salvar ${model.name} em ${qmeLabel(preset.slot)} · ${preset.name} · ${selected.id}? A troca usa os parâmetros iniciais do modelo e substitui edições temporárias na pedaleira.`
          : `Save ${model.name} to ${qmeLabel(preset.slot)} · ${preset.name} · ${selected.id}? This loads the model defaults and replaces unsaved pedal edits.`,
      )
    )
      return;
    lock.current = true;
    setBusy(true);
    try {
      const defaults = model.controls.map((c) => ({ id: c.id, value: c.initial ?? NaN }));
      downloadText(qmePrst(preset), qmeLabel(preset.slot) + '-backup.prst', 'application/octet-stream');
      await library.saveParameters(preset, [], { block: selected.id, code, defaults });
    } catch {
      setStatus(pt ? 'Falha ao confirmar a troca. Releia o preset.' : 'Could not verify the change. Read the preset again.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="qme-row">
      <label>
        {pt ? 'Modelo do bloco' : 'Block model'} · {selected.id}
        <select
          value={code}
          disabled={busy}
          onChange={(e) => {
            setCode(Number(e.target.value));
            setStatus('');
          }}
        >
          {!catalog.has(prefix + selected.algorithm) && <option value={selected.algorithm}>0x{selected.algorithm.toString(16)}</option>}
          {models.map(([key, m]) => (
            <option key={key} value={Number(key.slice(prefix.length))}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      {code !== selected.algorithm && (
        <>
          <button type="button" disabled={!ready || busy} onClick={() => void apply()}>
            {pt ? 'Salvar modelo na pedaleira' : 'Save model to pedal'}
          </button>
          <p>
            {dirty
              ? pt
                ? 'Salve ou desfaça os ajustes dos knobs primeiro.'
                : 'Save or reset your knob edits first.'
              : !active
                ? pt
                  ? 'Carregue este preset para trocar o modelo.'
                  : 'Load this preset to change the model.'
                : model?.controls.map((c) => c.name).join(' · ')}
          </p>
        </>
      )}
      {status && <p role="alert">{status}</p>}
    </div>
  );
}
