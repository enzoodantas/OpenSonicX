# Sonicake Matribox II (QME-100) no Linux

Em 21/12/2026, o Ubuntu 26.04.1 LTS reconheceu a Sonicake Matribox II via USB com o driver `snd-usb-audio`. O sistema expôs áudio e MIDI no modo esperado. A versão instalada e a troca de mensagens com a unidade ainda precisam de confirmação.

## Diagnóstico da conexão

| Item | Observação local |
| --- | --- |
| Identificação | Sonicake Matribox II, USB `84ef:0280`, 480 Mb/s |
| Áudio | 6 canais da pedaleira para o PC e 4 do PC para a pedaleira, 44,1 kHz, 16 ou 24 bits |
| MIDI | Interface USB 3, endpoints bulk `0x03` de saída do PC e `0x83` de entrada no PC |
| ALSA | Placa 2, MIDI bruto `hw:2,0`, sequenciador `24:0`, porta bidirecional `Matribox II MIDI 1` |
| Tráfego | 0 bytes enviados e 0 recebidos no momento da consulta |

Os valores vieram de `/sys/bus/usb/devices`, `/proc/asound/card2` e `/proc/asound/seq/clients`. Os números de placa e de porta podem mudar após reconexão. O descritor USB `bcdDevice=0101` não comprova a versão do firmware. O ambiente de análise não expôs `/dev/snd` nem permitiu acessar o PipeWire. Nenhum fluxo de áudio ou comando MIDI foi iniciado.

## Teste local de entrada

1. No computador com a pedaleira, abra `monitor.html` no Chrome, mantendo `midi.js` na mesma pasta. Se o navegador exigir localhost, execute `python3 -m http.server 8765 --bind 127.0.0.1` nessa pasta, abra [o monitor local](http://127.0.0.1:8765/monitor.html) e encerre o servidor com Ctrl+C ao terminar.
2. Clique em **Iniciar escuta**, permita MIDI e confira o nome da entrada. Mova o pedal de expressão. O monitor usa [Web MIDI](https://developer.mozilla.org/en-US/docs/Web/API/Web_MIDI_API) sem SysEx, escuta apenas uma entrada com nome compatível e não envia dados. O nome é um filtro, sem garantia de identificação física.
3. Registre se aparecem dados e quais canais são usados. Uma entrada aberta sem mensagens não comprova falha. A tabela do manual descreve comandos recebidos pela pedaleira, sem garantir que um movimento físico transmita o mesmo comando.
4. Para repetir a verificação simulada sem hardware, execute `node teste-midi.cjs`. Ela cobre filtragem de nomes, mensagens, desconexão, reconexão, portas ambíguas e parada da escuta.

## Atualização da pedaleira

A [página oficial da QME-100](https://www.sonicake.com/pages/matribox-ii-firmware-software-download) lista o firmware e o editor 1.3.0, lançados em 03/06/2026. O editor está disponível para Windows e macOS.

- Para conferir a versão, abra **GLOBAL → About**. Se já aparecer 1.3.0, a unidade está na versão mais recente publicada na data da consulta.
- Se for anterior, faça backup dos presets e use o editor e o firmware oficiais da QME-100. No Windows 11, consulte primeiro o aviso na página de downloads. Após atualizar, a Sonicake orienta recalibrar o pedal de expressão integrado em **GLOBAL → EXP Calibrate**.
- As [notas do firmware](https://cdn.shopify.com/s/files/1/0100/1950/4185/files/Matribox_II_Firmware_Release_Note_2e13013e-a013-40e8-a338-6410995081f2.pdf?v=1780541705) listam Digi Octa, Gate 3, Leslee, Auto Swell, Ice Delay e Haze. O tempo global mantém o BPM entre presets. As [notas do editor](https://cdn.shopify.com/s/files/1/0100/1950/4185/files/Matribox_II_Software_Release_Note.pdf?v=1780541676) confirmam que o módulo AMP pode carregar capturas NAM e compartilha os espaços de armazenamento com FX2.

## Procedência do OpenSonicX

O [projeto independente de Fernando Bona](https://github.com/fgbona/OpenSonicX) oferece aplicativo Linux e editor web. A [versão 2.2.1](https://github.com/fgbona/OpenSonicX/releases/tag/v2.2.1) tem tag com assinatura verificada pelo GitHub. O projeto lista a Matribox II comum como suporte futuro. A [documentação do protocolo](https://github.com/fgbona/OpenSonicX/blob/main/docs/matribox.md) descreve capturas da comunicação USB MIDI entre o editor oficial e uma **II Pro com firmware 1.2.2 e 240 presets**. A QME-100 tem 198 presets. Precisamos confirmar o formato dos dados antes de adaptar a leitura e a gravação.

O repositório declara [licença MIT](https://opensource.org/license/mit), que permite modificar e distribuir o código com os avisos de direitos autorais e de permissão. O README credita o catálogo a pocket-master-mcp e PocketEdit. Antes de incorporar código ou dados, conferir LICENSE, NOTICE e THIRD_PARTY_NOTICES.md na versão escolhida. Esses arquivos não puderam ser consultados individualmente nesta pesquisa. A análise se limitou à documentação e ao histórico público de versões.

## Primeira interface recomendada

Usar a tabela MIDI do [manual oficial 1.3.0](https://cdn.shopify.com/s/files/1/0100/1950/4185/files/Matribox_II_Online_Manual_EN_Firmware_V1.3.0.pdf?v=1780542623), páginas impressas 13, 17 e 40–43. Em **GLOBAL → USB Audio**, escolher **6-in/4-out**. O modo 2-in/2-out não transporta MIDI. Em **MIDI**, verificar **MIDI In Source → USB Only** ou **Mixed** e o canal de entrada USB.

| Função | Mensagem MIDI |
| --- | --- |
| Presets 01A a 42C | CC 0 com valor 0, seguido de Program Change de 0 a 125 |
| Presets 43A a 66C | CC 0 com valor 1, seguido de Program Change de 0 a 71 |
| Volume do preset | CC 7 de 0 a 100 |
| Controles rápidos 1, 2 e 3 | CC 16, 18 e 20 de 0 a 100 |
| FX1, FX2, AMP, NR, CAB, EQ, MOD, DLY, RVB e VOL | CC 48 a 57, respectivamente. Valores 0–63 desligam e 64–127 ligam |
| Afinador | CC 58, com os mesmos intervalos de liga/desliga |
| Tap tempo | CC 70 |

## Planejamento do fork

O [OpenSonicX já distribui um AppImage Linux](https://github.com/fgbona/OpenSonicX/blob/main/docs/desktop.md). A adaptação proposta é incluir o modelo QME-100. O plano se baseia na [estrutura documentada do projeto](https://github.com/fgbona/OpenSonicX#repository-layout). É preciso revisar o código da versão clonada antes de fechar os pontos de integração.

Na pasta original do estudo, `bash preparar-fork.sh` usa o [GitHub CLI](https://cli.github.com/manual/gh_repo_fork) autenticado como `enzoodantas`, cria ou reutiliza o fork público, confere a origem, clona em `OpenSonicX/`, configura `upstream` e cria a branch local `feature/matribox-ii-qme100`. Copia o estudo e o monitor para `qme100-linux/` sem commit ou push. Se a pasta de destino existir, o script para sem sobrescrevê-la.

1. **Reconhecimento.** Conferir a detecção de portas em `apps/web` e no aplicativo desktop. Separar II e II Pro antes de qualquer inicialização automática. Testar conexão, remoção, reconexão e dois aparelhos simultâneos. Verificar se o projeto original já incorporou o modelo.
2. **Controle MIDI básico.** Em `packages/core`, modelar a QME-100 com 66 bancos de três posições. Testar as fronteiras 01A, 42C, 43A e 66C e rejeitar posições inválidas. Com a saída e o canal escolhidos pelo usuário, fazer um teste manual reversível do afinador e restaurar o estado inicial. Distinguir o último comando enviado do estado confirmado na pedaleira.
3. **Leitura de presets.** Comparar mensagens do editor oficial da QME-100 com a implementação Pro em `packages/core/src/matribox/`. Validar identificação, blocos, tamanhos e respostas com amostras da unidade. Conferir os 198 nomes com o editor oficial. Manter a gravação desativada durante essa etapa.
4. **Edição e backup.** Validar uma edição temporária e sua reversão. Testar gravação apenas com backup verificado e uma posição de teste escolhida pelo usuário. Tratar IR e NAM separadamente. Deixar atualizações de firmware a cargo do editor oficial.
