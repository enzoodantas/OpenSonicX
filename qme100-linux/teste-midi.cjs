const { isMatriboxII, describeMessage, createMonitor } = require('./midi.js');

function check(ok, message) {
  if (!ok) throw Error(message);
}

async function test() {
  for (const name of ['Matribox II', 'Matribox II MIDI 1', 'Sonicake Matribox II', 'Matribox II:Matribox II MIDI 1 24:0']) {
    check(isMatriboxII(name), name);
  }
  for (const name of ['Matribox', 'Matribox II PRO', 'Matribox II Pro MIDI 1', 'Matribox III', 'Midi Through', null]) {
    check(!isMatriboxII(name), 'Porta incorreta aceita');
  }
  check(describeMessage([0xbf, 58, 127]) === 'Canal 16 · CC 58 · valor 127', 'CC');
  check(describeMessage([0xc0, 7]) === 'Canal 1 · programa 7', 'PC');
  check(describeMessage([0xf8]) === 'Pulso de relógio', 'Clock');
  const pedal = { name: 'Matribox II MIDI 1', state: 'connected', async open() {}, async close() {} };
  const pro = { name: 'Matribox II PRO', state: 'connected' };
  const access = {
    inputs: new Map([[1, pro]]),
    get outputs() {
      throw Error('Acesso à saída');
    },
  };
  let live, received;
  const stop = createMonitor(
    access,
    (_, ok) => {
      live = ok;
    },
    (data) => {
      received = data;
    },
  );
  check(!live, 'Pro isolada');
  access.inputs.set(2, pedal);
  access.onstatechange();
  await Promise.resolve();
  check(live, 'Abertura');
  pedal.onmidimessage({ data: [0xc0, 42] });
  check(received[1] === 42, 'Recepção');
  pedal.state = 'disconnected';
  access.onstatechange();
  check(!live && !pedal.onmidimessage, 'Desconexão');
  pedal.state = 'connected';
  access.onstatechange();
  await Promise.resolve();
  check(live, 'Reconexão');
  access.inputs.set(3, { ...pedal });
  access.onstatechange();
  check(!live && !pedal.onmidimessage, 'Entradas ambíguas');
  access.inputs.delete(3);
  access.onstatechange();
  stop();
  await Promise.resolve();
  check(!access.onstatechange && !pedal.onmidimessage && !live, 'Parada durante abertura');
  console.log('Testes MIDI simulados passaram.');
}
test();
