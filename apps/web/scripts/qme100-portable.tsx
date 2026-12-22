import { createRoot } from 'react-dom/client';
import { useState, useEffect } from 'react';
import { KnobGradients } from '@/components/KnobGradients';
import { MatriboxEditor } from '@/components/MatriboxEditor';
import { TOOLBAR_ACTIONS_ID } from '@/components/Toolbar';
import { QmeFirmware } from '@/components/QmeFirmware';
import { Qme100Panel } from '@/components/Qme100Panel';
import { LanguageSwitch, I18nProvider } from '@/components/I18n';
import { ThemeToggle } from '@/components/ThemeToggle';
import { isQme100Port, pedalOfPort, type MidiPort } from '@pocket-master/core';
import { findPedal, openMidi, webMidiPort } from '@/lib/midi';

import { parseQmeCatalog } from '@/lib/qmeCatalog';

declare const __QME_CATALOG__: string;
const bundled = __QME_CATALOG__ ? parseQmeCatalog(__QME_CATALOG__) : null;

const supported = (p: MIDIPort) => p.state === 'connected' && (isQme100Port(p.name) || pedalOfPort(p.name) === 'matribox');

function App() {
  const [access, setAccess] = useState<MIDIAccess | null>(null);
  const [port, setPort] = useState<{ pro: boolean; midi: MidiPort } | null>(null);
  const [status, setStatus] = useState('Conecte sua Matribox II ou II Pro por USB e permita o acesso MIDI no Chrome.');
  async function connect() {
    try {
      setAccess(await openMidi());
    } catch {
      setStatus('Verifique a permissão MIDI do Chrome e tente novamente.');
    }
  }
  useEffect(() => {
    if (!access) return;
    let current: { input: MIDIInput; output: MIDIOutput } | null = null;
    const sync = () => {
      const inputs = [...access.inputs.values()].filter(supported);
      const outputs = [...access.outputs.values()].filter(supported);
      const found = inputs.length === 1 && outputs.length === 1 ? findPedal(inputs, outputs) : null;
      if (!found) {
        current = null;
        setPort(null);
        setStatus(inputs.length > 1 || outputs.length > 1 ? 'Conecte apenas uma Matribox II.' : 'Procurando a Matribox II ou II Pro. Confira o cabo e o modo USB.');
        return;
      }
      const { input, output } = found;
      if (input === current?.input && output === current?.output) return;
      current = found;
      setPort(null);
      setStatus('Abrindo a porta MIDI…');
      Promise.all([input.open(), output.open()])
        .then(() => {
          if (current !== found) return;
          const raw = webMidiPort(input, output);
          setPort({
            pro: found.kind === 'matribox',
            midi: {
              listen: raw.listen,
              send(bytes) {
                if (current !== found || input.state !== 'connected' || output.state !== 'connected') throw Error();
                raw.send(bytes);
              },
            },
          });
        })
        .catch(() => {
          if (current !== found) return;
          setStatus('Falha ao abrir a porta MIDI. Tente novamente.');
          setAccess(null);
        });
    };
    access.onstatechange = sync;
    sync();
    return () => {
      current = null;
      access.onstatechange = null;
    };
  }, [access]);
  return (
    <>
      <KnobGradients />
      <header className="toolbar">
        <div className="brand">OpenSonicX</div>
        <div className="actions">
          <ThemeToggle />
          <LanguageSwitch />
          <div className="toolbar-slot" id={TOOLBAR_ACTIONS_ID} />
          {port && <span>{port.pro ? 'Matribox II Pro' : 'Matribox II'} · USB</span>}
        </div>
      </header>
      {port?.pro ? (
        <MatriboxEditor port={port.midi} />
      ) : port ? (
        <Qme100Panel port={port.midi} catalog={bundled} />
      ) : (
        <main className="qme qme-offline">
          <div>
            <h1>Matribox II / II Pro</h1>
            <p role="status">{status}</p>
            {!access && (
              <button type="button" onClick={connect}>
                Conectar MIDI
              </button>
            )}
          </div>
          <QmeFirmware />
        </main>
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    <App />
  </I18nProvider>,
);
