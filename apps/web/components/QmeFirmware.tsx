'use client';

import { useState } from 'react';
import { QME100_COUNT, QME130_SIZE, simulateQmeUpdate, verifyQmeBackup, type QmePreset, type QmeSimulation } from '@pocket-master/core';
import { useI18n } from './I18n';

export function QmeFirmware({ version, presets }: { version?: string | null; presets?: QmePreset[] }) {
  const { t, lang } = useI18n();
  const [result, setResult] = useState<QmeSimulation | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [invalid, setInvalid] = useState(false);
  const number = (value: number) => value.toLocaleString(lang === 'pt' ? 'pt-BR' : 'en-US');
  async function simulate(file: File) {
    setInvalid(false);
    setResult(null);
    setProgress(0);
    try {
      if (file.size !== QME130_SIZE) throw new Error();
      const bytes = new Uint8Array(await file.arrayBuffer());
      setResult(await simulateQmeUpdate(bytes, (done, total) => setProgress(done / total)));
    } catch {
      setInvalid(true);
    } finally {
      setProgress(null);
    }
  }
  return (
    <details className="qme-firmware">
      <summary>
        <strong>
          Firmware ·{' '}
          {presets ? (
            <>
              USB <code>{version === undefined ? '…' : (version ?? t('qme.fwUnknown'))}</code>
            </>
          ) : (
            'Offline'
          )}
        </strong>
        <span>{t(!presets ? 'qme.fwOffline' : version === '1.3.0' ? 'qme.fwInstalled' : 'qme.fwInspect')}</span>
      </summary>
      <p>
        {t('qme.fwNote')}{' '}
        <a href="https://www.sonicake.com/pages/matribox-ii-firmware-software-download" target="_blank" rel="noreferrer">
          {t('qme.fwDownload')} ↗
        </a>
      </p>
      <div className="qme-checks">
        <div>
          <label>
            {t('qme.fwImage')}
            <input
              type="file"
              accept=".bin"
              disabled={progress !== null}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void simulate(file);
              }}
            />
          </label>
          {progress !== null && <progress aria-label={t('qme.fwInspect')} max={1} value={progress} />}
          {invalid && <p role="alert">{t('qme.fwInvalid')}</p>}
          {result && <p role="status">{t('qme.fwDone', { n: number(result.packets), size: result.packetSize })}</p>}
        </div>
        {presets ? <BackupCheck key={presets.length} presets={presets} /> : <p>{t('qme.fwConnect')}</p>}
      </div>
      {result && (
        <>
          <dl className="qme-parts">
            {result.sections.map((section) => (
              <div key={section.id}>
                <dt>{section.label}</dt>
                <dd>{number(section.size)} B</dd>
                <dd>CRC-16 · {section.crc.toString(16).padStart(4, '0').toUpperCase()}</dd>
              </div>
            ))}
          </dl>
          <code className="qme-hash">SHA-256 · {result.sha256}</code>
        </>
      )}
      <p>{t('qme.fwCaution')}</p>
    </details>
  );
}

function BackupCheck({ presets }: { presets: QmePreset[] }) {
  const { t } = useI18n();
  const [status, setStatus] = useState<'pending' | 'invalid' | number | null>(null);
  const complete = presets.length === QME100_COUNT;
  async function check(file: File) {
    setStatus('pending');
    try {
      if (file.size > 512_000) throw new Error();
      setStatus(verifyQmeBackup(await file.text(), presets));
    } catch {
      setStatus('invalid');
    }
  }
  return (
    <div>
      <label>
        {t('qme.fwBackup')}
        <input
          type="file"
          accept=".json"
          disabled={!complete || status === 'pending'}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void check(file);
          }}
        />
      </label>
      {!complete && <p>{t('qme.fwWait')}</p>}
      {status === 'invalid' && <p role="alert">{t('qme.fwBadBackup')}</p>}
      {typeof status === 'number' && (status === 0 ? <p role="status">{t('qme.fwMatch')}</p> : <p role="alert">{t('qme.fwDiff', { n: status })}</p>)}
    </div>
  );
}
