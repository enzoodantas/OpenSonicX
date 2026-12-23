'use client';

import { useId, useState } from 'react';
import { QME100_NAME_MAX, qmeLabel, qmePresetCopy, validQmeName, type QmePreset } from '@pocket-master/core';
import type { useQmeLibrary } from '@/lib/useQmeLibrary';
import { Dialog } from './Dialog';
import { useI18n } from './I18n';

type Props = {
  library: ReturnType<typeof useQmeLibrary>;
  preset: QmePreset;
  onExport: (copy: QmePreset) => void;
  onClose: (saved?: QmePreset) => void;
};

export function QmeRename({ library, preset, onExport, onClose }: Props) {
  const { t } = useI18n();
  const hint = useId();
  const [name, setName] = useState(preset.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const slot = qmeLabel(preset.slot);
  const valid = validQmeName(name);
  const changed = valid && name.trim() !== preset.name;
  const blocked = library.reading
    ? t('qme.progress')
    : library.firmware !== '1.3.0'
      ? t('qme.nameFirmware')
      : library.live.slot !== preset.slot
        ? t('qme.nameActive', { slot })
        : library.drafts.has(preset)
          ? t('qme.nameDraft')
          : '';

  async function save() {
    if (busy || blocked || error || !changed) return;
    setBusy(true);
    try {
      const saved = await library.savePreset(preset, { name });
      onClose(saved);
    } catch (e) {
      setError(t(e instanceof Error && e.message === 'stale' ? 'qme.nameStale' : 'qme.nameFailed'));
      setBusy(false);
    }
  }

  return (
    <Dialog open locked={busy} title={`${t('slots.rename')} · ${slot} ${preset.name}`} onClose={() => onClose()}>
      <form
        className="qme-rename"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label>
          <span className="qme-row">
            {t('qme.newName')}
            <code aria-hidden="true">
              {name.length} / {QME100_NAME_MAX}
            </code>
          </span>
          <input
            type="text"
            value={name}
            disabled={busy}
            aria-invalid={!valid}
            aria-describedby={hint}
            autoComplete="off"
            spellCheck={false}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <p id={hint}>{t('qme.nameHint', { max: QME100_NAME_MAX })}</p>
        {error ? <p role="alert">{error}</p> : <p role="status">{busy ? t('qme.nameBusy') : blocked || t('qme.nameBackup')}</p>}
        <div className="qme-row">
          <button type="button" disabled={busy} onClick={() => onClose()}>
            {t('action.cancel')}
          </button>
          <button type="button" disabled={busy || !changed} onClick={() => onExport(qmePresetCopy(preset, { name }))}>
            {t('qme.fxFile')} ↓
          </button>
          <button type="submit" className="qme-save" disabled={busy || !changed || !!blocked || !!error}>
            {t('save.submit', { slot })}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
