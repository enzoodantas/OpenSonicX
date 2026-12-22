'use strict';

// Nomes observáveis pelo Web MIDI. O identificador USB não está disponível aqui.
function isMatriboxII(name) {
  return /^(?:sonicake )?matribox ii(?:[: ]+matribox ii)?(?: midi(?: 1)?)?(?: \d+:\d+)?$/i.test((name || '').trim().replace(/\s+/g, ' '));
}

function describeMessage(data) {
  const [status, a, b] = data;
  if (status === 0xf8) return 'Pulso de relógio';
  if (status === 0xfe) return 'Sinal de presença';
  if (status >= 0xf0) return 'Sistema';
  const channel = (status & 15) + 1;
  if ((status & 240) === 0xb0) return `Canal ${channel} · CC ${a} · valor ${b}`;
  if ((status & 240) === 0xc0) return `Canal ${channel} · programa ${a}`;
  return `Canal ${channel}`;
}

function createMonitor(access, show, receive) {
  let active = null;
  let stopped = false;

  function detach() {
    if (!active) return;
    const previous = active;
    active = null;
    previous.onmidimessage = null;
    previous.close().catch(() => {});
  }

  function detect() {
    if (stopped) return;
    const found = [...access.inputs.values()].filter((port) => port.state === 'connected' && isMatriboxII(port.name));
    if (found.length !== 1) {
      detach();
      show(found.length ? 'Há várias Matribox II. Conecte apenas uma.' : 'Aguardando a Matribox II. Confira o cabo e o modo USB 6-in/4-out.');
      return;
    }
    const port = found[0];
    if (active === port) return;
    detach();
    active = port;
    show('Abrindo entrada MIDI…');
    port
      .open()
      .then(() => {
        if (active !== port || stopped) return;
        port.onmidimessage = (event) => receive(event.data);
        show(`Escutando · ${port.name}`, true);
      })
      .catch(() => {
        if (active === port) show('Falha ao abrir a entrada. Pare a escuta e tente novamente.');
      });
  }

  access.onstatechange = detect;
  detect();
  return () => {
    stopped = true;
    access.onstatechange = null;
    detach();
    show('Escuta encerrada.');
  };
}

if (typeof module !== 'undefined') module.exports = { isMatriboxII, describeMessage, createMonitor };
