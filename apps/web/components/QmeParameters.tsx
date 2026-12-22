'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { qmeLabel, qmeParameterCopy, qmePrst, type QmeParameterChange, type QmePreset } from '@pocket-master/core';
import { downloadText } from '@/lib/backupStore';
import { qmeDisplayValue, type Parameter } from '@/lib/qmeCatalog';
import type { useQmeLibrary } from '@/lib/useQmeLibrary';
import { Dialog } from './Dialog';
import { Knob } from './Knob';
import { useI18n } from './I18n';

type Edit = QmeParameterChange & { name: string; original: number };
type Library = ReturnType<typeof useQmeLibrary>;
type Sender = Awaited<ReturnType<Library['previewParameters']>>;
type Props = {
  library: Library;
  preset: QmePreset;
  selected: QmePreset['chain'][number];
  controls: readonly Parameter[];
};

export function QmeParameters({ library, preset, selected, controls }: Props) {
  const pt = useI18n().lang === 'pt';
  const edits = library.drafts.get(preset) ?? [];
  const [dialog, setDialog] = useState<'listen' | 'save' | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const sender = useRef<Sender | null>(null);
  const queue = useRef(new Map<string, Edit>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const label = qmeLabel(preset.slot);
  const active = library.live.slot === preset.slot;
  const ready = active && !library.reading && library.firmware === '1.3.0';
  const dirty = edits.length > 0;
  const block = selected.id;
  const listen = pt ? 'Ouvir ao vivo' : 'Listen live';
  const save = pt ? 'Salvar na pedaleira' : 'Save to pedal';
  const failed = pt ? 'Não foi possível confirmar. Confira a pedaleira e leia novamente antes de tentar outra vez.' : 'Could not verify. Check the pedal and read again before retrying.';

  const stop = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    queue.current.clear();
    sender.current = null;
  }, []);
  // Keep only the latest value per control while dragging. Cancel unsent edits on navigation.
  function enqueue(change: Edit) {
    if (!sender.current) return;
    queue.current.set(`${change.block}-${change.id}`, change);
    function flush() {
      timer.current = null;
      const next = queue.current.entries().next().value;
      if (!next || !sender.current) return;
      queue.current.delete(next[0]);
      try {
        sender.current(next[1]);
        if (queue.current.size) timer.current = setTimeout(flush, 55);
      } catch {
        stop();
        setListening(false);
        setError(failed);
      }
    }
    if (timer.current === null) timer.current = setTimeout(flush, 55);
  }
  useEffect(() => {
    if (!ready) {
      stop();
      setListening(false);
    }
    return stop;
  }, [ready, stop]);

  function update(next: Edit[]) {
    library.setDrafts((previous) => {
      const drafts = new Map(previous);
      if (next.length) drafts.set(preset, next);
      else drafts.delete(preset);
      return drafts;
    });
    setNotice('');
    setError('');
  }
  function undo() {
    for (const edit of edits) enqueue({ ...edit, value: edit.original });
    update([]);
  }
  function file(copy: QmePreset, tag: string) {
    downloadText(qmePrst(copy), `${label}-${preset.name.replace(/[^\p{L}\p{N} _-]/gu, '_')}-${tag}.prst`, 'application/octet-stream');
  }
  async function confirm() {
    if (!ready || !dialog || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    stop();
    setListening(false);
    try {
      if (dialog === 'listen') {
        sender.current = await library.previewParameters(preset);
        setListening(true);
        for (const change of edits) enqueue(change);
      } else {
        const bytes = qmePrst(preset);
        localStorage.setItem(`qme100.before.${label}`, btoa(String.fromCharCode(...bytes)));
        file(preset, 'backup');
        await library.saveParameters(preset, edits);
        update([]);
        setNotice(pt ? 'Salvo e conferido por USB.' : 'Saved and verified over USB.');
      }
    } catch (e) {
      setError(
        e instanceof Error && e.message === 'stale'
          ? pt
            ? 'Este preset mudou na pedaleira. Exporte o rascunho e clique em Ler novamente.'
            : 'Preset changed on pedal. Export draft and rescan.'
          : failed,
      );
    } finally {
      setBusy(false);
      setDialog(null);
    }
  }

  function render(c: Parameter) {
    const original = selected.parameters[c.id];
    const edit = edits.find((e) => e.block === block && e.id === c.id);
    const value = edit?.value ?? original;
    const options = c.menu.size ? [...c.menu.keys()] : undefined;
    const range = options ? { min: Math.min(...options), max: Math.max(...options), step: 1 } : c.range;
    if (
      original == null ||
      value == null ||
      !range ||
      range.max <= range.min ||
      (block === 'CAB' && ![1, 5, 6].includes(c.id)) ||
      controls.filter((item) => item.id === c.id).length !== 1 ||
      (options ? !c.menu.has(original) : original < range.min - 0.0001 || original > range.max + 0.0001)
    ) {
      return (
        <dl className="qme-params">
          <div>
            <dt>{c.name}</dt>
            <dd>{qmeDisplayValue(c, value)}</dd>
          </div>
        </dl>
      );
    }
    function change(n: number) {
      if (original == null || !range || busy || !Number.isFinite(n)) return;
      const next: Edit = { block, id: c.id, value: n, original, name: c.name, ...range, options };
      const others = edits.filter((e) => e.block !== block || e.id !== c.id);
      if (Math.fround(n) !== original) others.push(next);
      update(others);
      enqueue(next);
    }
    if (options)
      return (
        <label data-edited={!!edit}>
          {c.name}
          <select value={value} onChange={(event) => change(Number(event.target.value))}>
            {options.map((n) => (
              <option key={n} value={n}>
                {c.menu.get(n)}
              </option>
            ))}
          </select>
        </label>
      );
    return <Knob label={c.name} {...range} value={value} display={qmeDisplayValue(c, value)} defaultValue={original} dirty={!!edit} onChange={change} />;
  }
  return (
    <div className="qme-edit">
      <div className="qme-dials">
        {controls.map((c, i) => (
          <div className="qme-control" key={`${block}-${c.id}-${i}`}>
            {render(c)}
          </div>
        ))}
      </div>
      <div className="qme-row qme-edit-actions">
        <button
          type="button"
          aria-pressed={listening}
          disabled={!ready || busy}
          onClick={() => {
            if (listening) {
              stop();
              setListening(false);
              setNotice(pt ? 'Envio pausado. Recarregue o preset para ouvir o original.' : 'Sending paused. Reload the preset to hear the original.');
            } else setDialog('listen');
          }}
        >
          {listening ? (pt ? 'Ao vivo · pausar' : 'Live · pause') : listen}
        </button>
        <button type="button" disabled={!dirty || busy} onClick={undo}>
          {pt ? 'Desfazer tudo' : 'Reset edits'}
        </button>
        {dirty && (
          <button type="button" onClick={() => file(qmeParameterCopy(preset, edits), 'draft')}>
            {pt ? 'Exportar rascunho' : 'Export draft'} ↓
          </button>
        )}
        <button type="button" className="qme-save" disabled={!dirty || !ready || busy} onClick={() => setDialog('save')}>
          {save}
          {dirty && ` · ${edits.length}`}
        </button>
      </div>
      <p role="status">
        {notice ||
          (library.reading
            ? pt
              ? 'Aguarde a leitura dos presets.'
              : 'Wait for the scan.'
            : library.firmware !== '1.3.0'
              ? pt
                ? 'Ouvir e salvar requerem firmware 1.3.0.'
                : 'Live and save require firmware 1.3.0.'
              : !active
                ? pt
                  ? 'Carregue este preset para ouvir ou salvar.'
                  : 'Load this preset to listen or save.'
                : listening
                  ? pt
                    ? 'Ao vivo · ajustes temporários. Salve para manter.'
                    : 'Live · temporary changes. Save to keep them.'
                  : pt
                    ? 'Prévia local · arraste o botão ou clique no número para digitar. Duplo clique no botão restaura o valor salvo.'
                    : 'Local preview · drag a knob or click its value to type. Double-click a knob to reset it.')}
      </p>
      {error && <p role="alert">{error}</p>}
      <Dialog open={!!dialog} locked={busy} title={`${dialog === 'save' ? save : listen} · ${label} ${preset.name}`} onClose={() => setDialog(null)}>
        {dialog === 'save' ? (
          <>
            <p>
              {pt
                ? 'O editor baixará um backup e substituirá este preset pelos ajustes abaixo. Mudanças feitas só na pedaleira serão descartadas.'
                : 'The editor will download a backup and replace this preset with the changes below. Unsaved pedal-only edits will be lost.'}
            </p>
            <ul>
              {edits.map((e) => (
                <li key={e.block + e.id}>
                  {e.block} · {e.name} {Number(e.original.toFixed(3))} → {e.value}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>
            {pt
              ? 'Recarregar o preset e enviar os ajustes enquanto você toca? Isso descarta edições não salvas na pedaleira. Comece com volume baixo.'
              : 'Reload the preset and send edits while playing? This discards unsaved edits on the pedal. Start at low volume.'}
          </p>
        )}
        <div className="qme-row">
          <button type="button" disabled={busy} onClick={() => setDialog(null)}>
            {pt ? 'Cancelar' : 'Cancel'}
          </button>
          <button type="button" className="qme-save" disabled={!ready || busy} onClick={() => void confirm()}>
            {busy ? '…' : dialog === 'save' ? save : listen}
          </button>
        </div>
      </Dialog>
    </div>
  );
}
