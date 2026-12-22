import { createRoot } from 'react-dom/client';
import { useState, useEffect } from 'react';
import { QmeFirmware } from '@/components/QmeFirmware';
import { Qme100Panel } from '@/components/Qme100Panel';
import { LanguageSwitch, I18nProvider } from '@/components/I18n';
import { ThemeToggle } from '@/components/ThemeToggle';
import { isQme100Port, type MidiPort } from '@pocket-master/core';
import { findPedal, openMidi, webMidiPort } from '@/lib/midi';

import { parseQmeCatalog } from '@/lib/qmeCatalog';

declare const __QME_CATALOG__: string;
const bundled = __QME_CATALOG__ ? parseQmeCatalog(__QME_CATALOG__) : null;

function App() {
  const [access, setAccess] = useState<MIDIAccess | null>(null);
  const [port, setPort] = useState<MidiPort | null>(null);
  const [status, setStatus] = useState('Conecte sua Matribox II por USB e permita o acesso MIDI no Chrome.');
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
      const inputs = [...access.inputs.values()].filter((p) => isQme100Port(p.name) && p.state === 'connected');
      const outputs = [...access.outputs.values()].filter((p) => isQme100Port(p.name) && p.state === 'connected');
      const found = findPedal(inputs, outputs);
      if (!found) {
        current = null;
        setPort(null);
        setStatus(inputs.length > 1 || outputs.length > 1 ? 'Conecte apenas uma Matribox II.' : 'Procurando a Matribox II. Confira o cabo e o modo USB 6-in/4-out.');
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
            listen: raw.listen,
            send(bytes) {
              if (current !== found || input.state !== 'connected' || output.state !== 'connected') throw Error();
              raw.send(bytes);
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
      <header className="toolbar">
        <div className="brand">OpenSonicX</div>
        <div className="actions">
          <ThemeToggle />
          <LanguageSwitch />
          {port && <span>Matribox II · USB</span>}
        </div>
      </header>
      {port ? (
        <Qme100Panel port={port} catalog={bundled} />
      ) : (
        <main className="qme qme-offline">
          <div>
            <h1>Matribox II</h1>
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
