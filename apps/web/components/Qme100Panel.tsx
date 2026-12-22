'use client';

import { useState } from 'react';
import { qmeEffect, qmeLabel, QME100_SLOTS, QME100_SWITCHES, QME100_LEVELS, qme100Message, toHex, type MidiPort, type Qme100Command } from '@pocket-master/core';
import { useQmeLibrary } from '@/lib/useQmeLibrary';
import { QmeLibrary, StoredChain } from './QmeLibrary';
import type { QmeCatalog } from '@/lib/qmeCatalog';
import { QmeFirmware } from './QmeFirmware';
import { QmeEffects } from './QmeEffects';
import { Qme100Pedal } from './Qme100Pedal';
import { Dialog } from './Dialog';
import { useI18n } from './I18n';

type Switch = keyof typeof QME100_SWITCHES;
type Level = keyof typeof QME100_LEVELS;
const switches = Object.keys(QME100_SWITCHES) as Switch[];
const levels = Object.keys(QME100_LEVELS) as Level[];

export function Qme100Panel({ port, catalog = null }: { port: MidiPort; catalog?: QmeCatalog | null }) {
  const { t } = useI18n();
  const library = useQmeLibrary(port);
  const [channel, setChannel] = useState(0);
  const [slot, setSlot] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [sent, setSent] = useState('—');
  const current = library.presets[slot];
  const [error, setError] = useState(false);
  const [states, setStates] = useState<Partial<Record<Switch, boolean>>>({});
  const [loaded, setLoaded] = useState<number | null>(null);

  const boot = library.bootloader;
  if (boot)
    return (
      <main className="qme qme-offline">
        <section className="qme-boot" role="status">
          <small>SONICAKE · MATRIBOX II</small>
          <h1>{t('qme.bootMode')}</h1>
          <p>{boot === 'unknown' ? t('qme.bootUnknown') : `${boot.model} · Bootloader ${boot.version} · ${boot.packetSize} B`}</p>
          <p>{t('qme.bootHelp')}</p>
        </section>
      </main>
    );

  const applicationReady = !!library.firmware || library.presets.length > 0;
  function send(command: Qme100Command, label: string) {
    if (!channel || !applicationReady || library.reading) return;
    try {
      const bytes = qme100Message(channel, command);
      port.send(bytes);
      setError(false);
      setSent(`${label} · ${toHex(bytes)}`);
      if (command.type === 'preset') {
        setLoaded(slot);
        setStates({});
      }
      if (command.type === 'switch') setStates((prev) => ({ ...prev, [command.control]: command.on }));
    } catch {
      setError(true);
    }
  }

  function toggle(control: Switch) {
    const name = control === 'tuner' ? t('action.tuner') : control;
    return (
      <div key={control} className="qme-switch" role="group" aria-label={name}>
        <strong>{name}</strong>
        <div>
          {[false, true].map((on) => {
            const action = t(on ? 'block.on' : 'block.off');
            return (
              <button key={action} type="button" aria-label={`${name} ${action}`} aria-pressed={states[control] === on} onClick={() => send({ type: 'switch', control, on }, `${name} ${action}`)}>
                {action}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <main className="qme">
      <QmeLibrary library={library} selected={slot} select={setSlot} />
      <div className="qme-console">
        <header>
          <Qme100Pedal label={current ? `${qmeLabel(slot)} ${current.name}` : 'MATRIBOX II'} />
          <div className="qme-heading">
            <small>SONICAKE · QME-100</small>
            <h1>Matribox II</h1>
            <label>
              {t('qme.channel')}
              <select
                value={channel}
                onChange={(e) => {
                  setChannel(Number(e.target.value));
                  setStates({});
                  setSent('—');
                  setLoaded(null);
                }}
              >
                <option value={0}>{t('qme.choose')}</option>
                {Array.from({ length: 16 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
            <p>{channel ? t('qme.note') : t('qme.setup')}</p>
          </div>
        </header>
        <QmeFirmware version={library.firmware} presets={library.presets} />
        {current && <StoredChain bundled={catalog} preset={current} canLoad={!!channel && !library.reading} load={() => setConfirm(true)} />}
        {current && (
          <QmeEffects
            key={`fx-${slot}`}
            preset={current}
            firmware={library.firmware}
            ready={!!channel && !library.reading}
            audition={async (firmware, block, code) => {
              setStates({});
              setLoaded(null);
              setSent('—');
              await library.audition(firmware, slot, block, code, channel);
              setLoaded(slot);
              setSent(`${qmeLabel(slot)} · ${block} · ${qmeEffect(block, code)?.name}`);
            }}
          />
        )}
        <Dialog open={confirm} title={`${t('qme.load')} · ${qmeLabel(slot)}`} onClose={() => setConfirm(false)}>
          <p>{t('qme.warning')}</p>
          <div className="qme-row">
            <button type="button" onClick={() => setConfirm(false)}>
              {t('action.cancel')}
            </button>
            <button
              type="button"
              className="qme-load"
              onClick={() => {
                setConfirm(false);
                send({ type: 'preset', bank: Math.floor(slot / 3) + 1, slot: QME100_SLOTS[slot % 3]! }, qmeLabel(slot));
              }}
            >
              {t('qme.load')}
            </button>
          </div>
        </Dialog>
        <div className="qme-log">
          <div role="status">
            <small>{t('qme.sent')}</small>
            <code>{sent}</code>
          </div>
          <div>
            <small>{t('qme.received')}</small>
            <code>{library.received}</code>
          </div>
        </div>
        {error && <p role="alert">{t('qme.error')}</p>}
        <fieldset key={channel} disabled={!applicationReady || !channel || library.reading} className="qme-grid">
          <section className="qme-tools">
            {toggle('tuner')}
            <button type="button" onClick={() => send({ type: 'tap' }, t('mb.tap'))}>
              {t('mb.tap')}
            </button>
            <ValueControl label="BPM" min={40} max={250} apply={(bpm) => send({ type: 'tempo', bpm }, `${bpm} BPM`)} />
          </section>
          <section className="qme-wide">
            <h2>{t('qme.effects')}</h2>
            <div className="qme-blocks">{switches.filter((name) => name !== 'tuner').map(toggle)}</div>
          </section>
          <section className="qme-wide">
            <h2>{t('qme.values')}</h2>
            <div className="qme-levels">
              {levels.map((control, i) => {
                const label = control === 'volume' ? t('diff.volume') : t('qme.quick', { n: i });
                return <ValueControl key={control + String(loaded)} label={label} min={0} max={100} apply={(value) => send({ type: 'level', control, value }, `${label} ${value}`)} />;
              })}
            </div>
          </section>
        </fieldset>
      </div>
    </main>
  );
}

function ValueControl({ label, min, max, apply }: { label: string; min: number; max: number; apply: (n: number) => void }) {
  const { t } = useI18n();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const input = event.currentTarget.elements.namedItem('value') as HTMLInputElement;
        apply(input.valueAsNumber);
      }}
    >
      <label>
        {label}
        <input type="number" name="value" required min={min} max={max} placeholder={`${min}–${max}`} />
      </label>
      <button type="submit" aria-label={`${t('assistant.send')} · ${label}`}>
        {t('assistant.send')}
      </button>
    </form>
  );
}
