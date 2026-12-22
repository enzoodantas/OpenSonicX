'use client';

import { useState } from 'react';
import { QME130_EFFECTS, qmeEffectCopy, qmeLabel, qmePrst, type QmePreset } from '@pocket-master/core';
import { downloadText } from '@/lib/backupStore';
import { qmeDisplayValue } from '@/lib/qmeCatalog';
import { Dialog } from './Dialog';
import { useI18n } from './I18n';

interface Props {
  preset: QmePreset;
  ready: boolean;
  firmware: string | null | undefined;
  audition: (firmware: string, block: string, code: number) => Promise<void>;
}

export function QmeEffects({ preset, ready, firmware, audition }: Props) {
  const { t } = useI18n();
  const [effect, choose] = useState(QME130_EFFECTS[0]!);
  const [block, setBlock] = useState(effect.blocks[0]!);
  const [confirmed, check] = useState(false);
  const [state, setState] = useState<'idle' | 'confirm' | 'pending' | 'success' | 'failed'>('idle');
  const busy = state === 'pending';
  const label = qmeLabel(preset.slot);
  const compatible = firmware === '1.3.0';
  const allowed = compatible && ready && confirmed && !busy;
  async function play() {
    if (!allowed || state !== 'confirm') return;
    setState('pending');
    try {
      await audition(firmware, block, effect.code);
      setState('success');
    } catch {
      setState('failed');
    }
  }
  function save() {
    const copy = qmeEffectCopy(preset, block, effect.code);
    downloadText(qmePrst(copy), `${label}-${block}-${effect.name}-v130.prst`, 'application/octet-stream');
  }
  return (
    <section className="qme-fx">
      <div className="qme-row">
        <h2>{t('qme.fx')} · 1.3.0</h2>
        <small>QME-100</small>
      </div>
      <p className="qme-fx-intro">{t('qme.fxIntro')}</p>
      <div className="qme-models">
        {QME130_EFFECTS.map((fx) => (
          <button
            type="button"
            key={fx.code}
            aria-pressed={effect === fx}
            onClick={() => {
              choose(fx);
              setBlock(fx.blocks[0]!);
              setState('idle');
            }}
          >
            <small>{fx.blocks.join(' / ')}</small>
            {fx.name}
          </button>
        ))}
      </div>
      <details>
        <summary>
          {block} · {effect.name} · {effect.controls.length} {t('qme.fxParams')}
        </summary>
        <p>{t('qme.fxHelp')}</p>
        <dl className="qme-params">
          {effect.controls.map((p) => (
            <div key={p.id}>
              <dt>{p.name}</dt>
              <dd>{qmeDisplayValue(p, p.initial)}</dd>
            </div>
          ))}
        </dl>
      </details>
      <div className="qme-row">
        <div className="qme-row">
          <code>{label}</code>
          {effect.blocks.map((b) => (
            <button
              type="button"
              key={b}
              aria-pressed={block === b}
              onClick={() => {
                setBlock(b);
                setState('idle');
              }}
            >
              {b}
            </button>
          ))}
          <button type="button" onClick={save}>
            {t('qme.fxFile')} .prst ↓
          </button>
        </div>
        <button type="button" className="qme-load" disabled={!allowed} onClick={() => setState('confirm')}>
          {t('qme.fxTry')}
        </button>
      </div>
      {compatible && (
        <label>
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => {
              check(e.target.checked);
              setState('idle');
            }}
          />
          {t('qme.fxCheck')}
        </label>
      )}
      {!compatible ? <p>{t('qme.fxVersion')}</p> : !ready && <p>{t('qme.fxReady')}</p>}
      {state === 'failed' && <p role="alert">{t('qme.fxFailed')}</p>}
      {state === 'success' && <p role="status">{t('qme.fxSuccess')}</p>}
      <Dialog open={state === 'confirm' || busy} locked={busy} title={t('qme.fxTry')} onClose={() => setState('idle')}>
        <p>{busy ? t('qme.fxPending') : t('qme.fxConfirm', { slot: label, block, effect: effect.name })}</p>
        <div className="qme-row">
          <button type="button" disabled={busy} onClick={() => setState('idle')}>
            {t('action.cancel')}
          </button>
          <button type="button" className="qme-load" disabled={!allowed} onClick={() => void play()}>
            {t('qme.fxTry')}
          </button>
        </div>
      </Dialog>
    </section>
  );
}
