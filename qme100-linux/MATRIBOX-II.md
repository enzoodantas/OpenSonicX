# Sonicake Matribox II (QME-100) no Linux

Em 21/12/2026, o Ubuntu 26.04.1 LTS reconheceu a Sonicake Matribox II via USB com o driver `snd-usb-audio`. O sistema expôs áudio e MIDI no modo esperado. Em 22/12/2026, confirmamos a leitura de presets por USB MIDI. A unidade de teste indica 1.2.1 em GLOBAL → About.

## Diagnóstico da conexão

| Item | Observação local |
| --- | --- |
| Identificação | Sonicake Matribox II, USB `84ef:0280`, 480 Mb/s |
| Áudio | 6 canais da pedaleira para o PC e 4 do PC para a pedaleira, 44,1 kHz, 16 ou 24 bits |
| MIDI | Interface USB 3, endpoints bulk `0x03` de saída do PC e `0x83` de entrada no PC |
| ALSA | Placa 2, MIDI bruto `hw:2,0`, sequenciador `24:0`, porta bidirecional `Matribox II MIDI 1` |
| Tráfego | Cada leitura de preset enviou 46 bytes e recebeu 2.498 bytes, incluindo os cabeçalhos e delimitadores |

Os valores vieram de `/sys/bus/usb/devices`, `/proc/asound/card2` e `/proc/asound/seq/clients`. Os números de placa e de porta podem mudar após reconexão. O descritor USB `bcdDevice=0101` não comprova a versão do firmware.

## Compatibilidade com o OpenSonicX em 22/12/2026

Comparamos a unidade com a [implementação da Pro em 3d67a1e](https://github.com/fgbona/OpenSonicX/blob/3d67a1e07a5bcce98367cdc6c27698736a0cc306/docs/matribox.md). A consulta universal de identidade ficou sem resposta. Usamos uma solicitação de leitura de posição salva baseada no [protocolo independente da Matribox II](https://github.com/phellipeandrade/matribox-ii-mcp-server/blob/3611259fc2d0702b90c9cd2fa6b5a4df8acc0b56/research/preset-protocol.md). O teste usou somente leitura, sem selecionar ou gravar presets.

- O ALSA recebeu respostas das posições 01A, 42C, 43A e 66C. Os índices devolvidos foram 0, 125, 126 e 197. Cada resposta trouxe sete mensagens SysEx com 185 bytes úteis nas seis primeiras e 90 na última.
- Uma consulta independente pelo Web MIDI do Chrome com SysEx habilitado repetiu a leitura de 01A. O nome, a ordem e os dados dos blocos coincidiram com a leitura via ALSA.
- O interpretador da Pro rejeitou o cabeçalho real da QME-100. Mesmo depois de remontar a resposta, o interpretador de presets da Pro rejeitou o tamanho. As duas verificações devem continuar ativas para a Pro.

| Característica | Pro no projeto original | QME-100 |
| --- | --- | --- |
| Posições | 60 bancos de 4 | 66 bancos de 3 |
| Prefixo SysEx | `F0 21 25 4D 50 00 00` | `F0 21 25 7E 47 50 2D 32` |
| Preset lido | 1.211 bytes após descompressão, seções | 1.200 bytes após remontagem, campos de posição fixa |
| Acesso à posição | A rotina da Pro seleciona antes de ler | A consulta direta devolveu a posição pedida |
| Blocos simultâneos e IRs do usuário | 12 e 20 | 10 e 15 |
| Ativação dos blocos | CC 43–54 por posição | CC 48–57 por função |
| BPM | 40–300 | 40–250 |

A QME-100 retornou 12 registros de 72 bytes a partir do deslocamento 120 em cada uma das quatro leituras. A capacidade de processamento simultâneo é de dez blocos segundo a [Sonicake](https://www.sonicake.com/products/matribox-ii). Preservar os doze registros e os 216 bytes finais ao analisar os dados. O nome ocupa até 16 bytes no deslocamento 28 e a ordem começa em 108. Confirmar o significado dos campos com dados de outros timbres antes de editar.

## Painel MIDI no OpenSonicX

Siga as [instruções de instalação](../README.pt-BR.md#como-usar-este-fork-no-linux). O editor completo prioriza os outros modelos já suportados quando estão conectados juntos. No HTML portátil, conecte uma Matribox por vez. O nome da porta seleciona o editor da QME-100 ou da Pro.

1. A leitura automática consulta uma posição por vez e pode ser cancelada e retomada. A prévia e o visor 3D mostram a posição salva. Arraste o modelo ou use as setas para girá-lo. A vista inicial volta após 15 segundos de inatividade ou ao pressionar Enter.
2. A cadeia mostra o modelo abaixo de cada bloco, inclusive quando está desligado. Se faltarem nomes ou knobs, clique em **Abrir algorithm.xml** e escolha o catálogo da Matribox II. No Windows, procure em `Sonicake/Matribox II/Resource/Matribox II/File/algorithm.xml` na pasta de instalação. O navegador guarda o catálogo validado no armazenamento local, quando disponível. Para trocar a versão, clique em **Catálogo**. O painel usa o campo `ID` do controle como índice de armazenamento. Sem correspondência, mantém o código hexadecimal.
3. **Exportar preset** gera um arquivo `.prst` de 1.259 bytes. **Backup** fica disponível após 198 leituras e gera JSON com um arquivo por posição em Base64. O arquivo preserva dados desconhecidos no preset, inclusive os campos de CAB que não representam números finitos. Mantenha também um backup oficial. A restauração, os arquivos externos de IR e as capturas NAM estão fora dessa exportação.
4. Para comandos ao vivo, selecione o canal de **Input Ch (USB)**. Para Omni, use 1. O afinador, os blocos, o andamento, o volume e os controles rápidos atuam no som ativo. Os indicadores de envio registram comandos locais. **Na pedaleira** mostra a posição ativa e a última mudança recebida. No preset ativo, os LEDs acompanham os blocos alterados. A exportação e o backup continuam usando os dados salvos.
5. **Carregar na pedaleira** pede confirmação antes de enviar a troca de banco e programa. Um clique na lista mostra a prévia. Use **duplo clique** ou **Enter** para carregar e escolha o canal MIDI USB na confirmação. Ative **Troca direta nesta sessão** para pular a confirmação ao mudar de preset. Salve as edições na pedaleira antes de trocar, pois a troca descarta alterações pendentes.
6. **Novidades do firmware** apresenta os efeitos adicionados em cada versão. Selecione um modelo para consultar os parâmetros padrão sem mudar o timbre.

Na Matribox II com firmware 1.3.0, observamos por USB que cada toque no CTRL alternando o FX2 produziu um registro de bloco `0x0015` seguido de um registro `0x000F`. O primeiro atualiza os LEDs e o segundo anima o botão. O editor acompanha a posição inicial no deslocamento 8 da resposta de sistema e as mudanças de posição em `0x1008` com seletor zero. A recepção desses eventos não envia comandos de volta.

### Edição de parâmetros da QME-100

1. Selecione um bloco e abra o arquivo original `algorithm.xml` se o catálogo ainda não estiver carregado. Arraste um botão para cima ou para baixo, use a roda do mouse ou clique no valor para digitar. Shift permite ajuste fino. Um duplo clique restaura o valor salvo. O ponto ao lado do número do preset identifica um rascunho local. **Exportar rascunho** inclui as alterações. **Exportar preset** mantém a cópia salva.
2. Com o firmware 1.3.0 e o preset ativo, **Ouvir ao vivo** recarrega o som salvo e envia os ajustes temporariamente. Comece com volume baixo. **Salvar na pedaleira** grava o rascunho sobre o preset salvo, inclusive se a prévia estiver pausada. Confira o destino e a lista antes de confirmar. O editor baixa um backup, confere se o preset mudou e verifica a gravação por USB. Edições feitas só na pedaleira podem ser descartadas. Salve ou exporte os rascunhos antes de desconectar. A restauração automática ainda não está disponível.

A prévia usa o registro `0x0005` com o ID do controle. O firmware pode omitir confirmações repetidas. A gravação usa sete fragmentos de até 183 bytes para o preset ativo e compara os campos estáveis após reler a posição. Se a confirmação falhar, confira a pedaleira e releia a biblioteca antes de tentar outra vez. O editor não repete gravações automaticamente.

A lógica MIDI fica em `packages/core/src/qme100.ts`. O leitor e o exportador ficam em `packages/core/src/qme100-preset.ts`. O componente `apps/web/components/Qme100Panel.tsx` é compartilhado pelo editor e pela versão portátil.

### Validação em 22/12/2026

- O Chrome leu **198 de 198** posições da QME-100 por USB no Linux. As consultas diretas usaram o comando `0x11`. O teste bloqueou qualquer outra mensagem de saída. Não houve troca de som, gravação nem atualização de firmware.
- O teste de exportação conferiu tamanho, posição, CRC-32 e soma dos bytes dos 198 arquivos do JSON com uma implementação independente. O arquivo individual de 61C coincidiu com a entrada do backup.
- Em 01A, 42C, 43A, 61C e 66C, o nome, a ordem e os 12 blocos exportados coincidiram com as capturas ALSA independentes. Algumas posições de memória mudam entre consultas do mesmo preset. Todas as diferenças ficaram nos [campos variáveis já documentados](https://github.com/phellipeandrade/matribox-ii-mcp-server/blob/3611259fc2d0702b90c9cd2fa6b5a4df8acc0b56/matribox_ii_mcp/preset_files.py). Para comparar duas leituras, considere esses campos antes de concluir que o timbre mudou.
- O teste simulado em `apps/web/e2e/qme100.spec.ts` cobre rotação, cancelamento e retomada, abertura do catálogo, confirmação de troca, controle MIDI e desconexão. Os nomes e valores da captura de tela no README são exemplos simulados.

## Teste local de entrada

1. No computador com a pedaleira, abra `monitor.html` no Chrome, mantendo `midi.js` na mesma pasta. Se o navegador exigir localhost, execute `python3 -m http.server 8765 --bind 127.0.0.1` nessa pasta, abra [o monitor local](http://127.0.0.1:8765/monitor.html) e encerre o servidor com Ctrl+C ao terminar.
2. Clique em **Iniciar escuta**, permita MIDI e confira o nome da entrada. Mova o pedal de expressão. O monitor usa [Web MIDI](https://developer.mozilla.org/en-US/docs/Web/API/Web_MIDI_API) sem SysEx, escuta apenas uma entrada com nome compatível e não envia dados. O nome é um filtro, sem garantia de identificação física.
3. Registre se aparecem dados e quais canais são usados. Uma entrada aberta sem mensagens não comprova falha. A tabela do manual descreve comandos recebidos pela pedaleira, sem garantir que um movimento físico transmita o mesmo comando.
4. Para repetir a verificação simulada sem hardware, execute `node teste-midi.cjs`. Ela cobre filtragem de nomes, mensagens, desconexão, reconexão, portas ambíguas e parada da escuta.

## Verificação local e simulação

**A leitura da versão foi validada por USB com 1.2.1 e 1.3.0.** O painel e o diagnóstico `firmware.mts` simulam a transferência. O [cliente nativo](NATIVO.md) é separado e foi usado na atualização física.

1. Abra o HTML portátil e expanda **Firmware · Offline**, ou conecte a pedaleira e abra **Firmware · USB**. Selecione o `.bin` oficial da versão 1.3.0. O arquivo permanece no computador.
2. Com a pedaleira conectada, espere a leitura de 198 posições. Selecione o backup `Matribox-II-198.json` já salvo ou baixe uma cópia pelo botão **Backup**. Se o arquivo estiver em um ZIP, extraia o JSON primeiro.
3. O verificador exige todos os slots em ordem e reconstrói os 198 arquivos, conferindo estrutura, CRC-32 e soma final. Ele compara nome, ordem e dados dos 12 blocos com a leitura USB. Campos de serviço que podem mudar entre leituras ficam fora da comparação. A verificação não testa restauração, IRs, capturas NAM ou ajustes globais.
4. Se a versão USB estiver ausente ou divergir de **GLOBAL → About**, reconecte a unidade e repita a leitura. A exportação de cópias funciona com firmware antigo. O teste ao vivo dos seis efeitos novos exige a leitura USB de 1.3.0 e confirmação no painel.

### Como a versão é lida

Na conexão e a cada leitura completa, o editor solicita o registro `0x1006` por SysEx. A unidade devolveu cinco páginas, com 814 bytes após remontagem. O registro começa com `07 10 4C 00` seguido dos bytes de revisão, versão menor, versão maior e zero. A versão 1.2.1 retornou `01 02 01 00` e a versão 1.3.0 retornou `00 03 01 00`. Uma resposta incompleta, duplicada ou com formato desconhecido não libera o teste ao vivo. Os demais ajustes do registro são descartados.

Nos testes físicos no Chrome com as duas versões, permitimos somente a consulta de versão e as 198 leituras de presets. Em 1.3.0, o editor mostrou os seis modelos novos e confirmou que a biblioteca correspondia ao backup anterior. O teste de troca de efeito usou uma porta simulada.

### Teste físico do bootloader no Linux

Em 22/12/2026, uma sessão de diagnóstico separada do editor confirmou o ciclo de entrada, consulta de identidade e retorno em uma QME-100. A porta MIDI manteve o nome **Matribox II MIDI 1**. O identificador USB mudou nos dois reinícios.

| Etapa | USB | Resposta observada |
| --- | --- | --- |
| Aplicação antes do teste | `84ef:0280` | Firmware 1.2.1 e leitura de 198 presets |
| Modo de atualização | `84ef:0281` | QME-100, bootloader V1.0.0, pacote de 180 bytes |
| Aplicação após o retorno | `84ef:0280` | Firmware 1.2.1 e leitura de 198 presets |

A consulta de identidade `F0 7E 48 01 F7` ficou sem resposta em modo normal. No bootloader, retornou 39 bytes. As posições 36 e 37, contadas a partir de zero, contêm `0B 04`. Juntas formam `0xB4`, ou 180 bytes de dados originais por pacote. A versão V1.0.0 identifica o carregador e independe da versão do firmware de áudio.

O teste voltou ao modo normal sem selecionar seção nem enviar cabeçalho ou pacote de firmware. Antes e depois, os nomes, a ordem dos blocos e seus parâmetros nos 198 presets coincidiram com o backup. Algumas varreduras precisaram repetir uma leitura. Esse teste não verifica restauração de IRs, capturas NAM ou recuperação após falha de gravação.

O editor consulta a identidade do bootloader somente se a consulta da versão do aplicativo falhar. Ao receber uma mensagem com o prefixo do bootloader, suspende a leitura de presets e os controles MIDI, inclusive em caso de resposta truncada. Os testes do navegador reproduzem a resposta de identificação observada, sem reiniciar a unidade. Durante uma atualização, mantenha aberto apenas o atualizador usado na operação.

### Arquivo aceito

O verificador aceita apenas o arquivo original `QME-100_FW_USB_V1.3.0.bin` de 5.447.156 bytes. A referência SHA-256 é calculada sobre a cópia obtida da Sonicake, sem assinatura digital verificada pelo projeto.

```text
da4c40a48673c5c4e6ec37717f9cb78d0dc7c461eb5c47757d0a5f89398e5561
```

O arquivo HTFW começa com um cabeçalho de 56 bytes e quatro entradas de 16 bytes. Os deslocamentos partem do byte 120. O CRC-16/MODBUS do arquivo cobre os bytes a partir da posição 6 e vale `3767`. Cada seção tem CRC próprio. A imagem contém um banco de presets e exige cuidado com os dados de usuário.

| Seção | ID | Bytes | CRC-16 | Pacotes de 180 bytes |
| --- | --- | ---: | --- | ---: |
| MCU | 0 | 3.264.516 | B267 | 18.137 |
| IR | 1 | 258.048 | 1219 | 1.434 |
| Presets | 2 | 131.072 | 3517 | 729 |
| DSP | 16 | 1.793.400 | ED1F | 9.964 |

### Diagnóstico sem USB

Na raiz do repositório, com Node.js 22.18 ou superior, execute a simulação com seu arquivo local. O teste opcional usa também um segundo tamanho de pacote. A imagem de firmware não acompanha o código.

```sh
FW="/caminho/QME-100_FW_USB_V1.3.0.bin"
node qme100-linux/firmware.mts "$FW"
QME_FIRMWARE="$FW" node --test packages/core/test/qme100*.test.ts
```

O simulador em `packages/core/src/qme100-bootloader.ts` processa quatro seções em ordem. Um receptor em memória confere cabeçalho, sequência, preenchimento, soma e cada byte reconstruído. A simulação da versão 1.3.0 gera **30.264 pacotes de dados**, usando os 180 bytes informados pelo bootloader V1.0.0. A comparação com uma captura usa o tamanho informado na própria captura. O modelo foi elaborado a partir do formato da QME-100 e do fluxo do editor oficial. Usamos o [protocolo da Pro](https://github.com/zxmarcos/matribox-studio/blob/main/matribox/usb/qmeupdate.py) para comparação. A Pro usa outro contêiner e outra sequência de versão.

Se já existir uma captura de uma atualização oficial autorizada da QME-100, o segundo argumento permite compará-la sem conectar a pedaleira.

```sh
node qme100-linux/firmware.mts "$FW" conversa.syx
```

O formato esperado é uma sequência binária contínua de mensagens SysEx completas, em ambas as direções, alternando envio e resposta. Começa na consulta de identificação do carregador e termina no pedido de reinício, sem cabeçalhos USB ou marcas de tempo. O comparador para na primeira divergência e indica o número da mensagem. Uma captura pode conter firmware e identificadores privados. Mantenha-a fora do repositório.

### Editor oficial conectado a uma QME-100 virtual

O [laboratório Linux](virtual/README.md) executou o editor de Windows 1.3.1 sem modificações em uma máquina virtual sem acesso ao USB da pedaleira. Na execução completa sem recusas, as 30.279 mensagens do editor coincidiram byte a byte com o modelo, da consulta de identidade ao pedido de reinício. Foram 30.264 pacotes de dados e 15 comandos de controle. As 30.278 respostas vieram do receptor virtual.

Ao recusar o pacote 129 uma vez, observamos o reenvio do mesmo conteúdo. Ao omitir a resposta, a transmissão parou. A recusa contínua provocou mais de mil tentativas até interrompermos o ensaio. O teste opcional com `QME_FIRMWARE` compara o SHA-256 da sequência sem recusas com o valor observado no editor. O arquivo da captura permanece privado.

### Cliente nativo para Linux

O [guia do cliente ALSA](NATIVO.md) explica a leitura nativa, o ensaio com e sem USB e os limites da gravação experimental. No teste físico, o comando de ciclo confirmou a versão 1.2.1 e os 198 presets antes e depois de dois reinícios. Nenhuma seção de firmware foi enviada à unidade.

### O que falta validar no hardware

O cliente nativo completou uma atualização física de 1.2.1 para 1.3.0. Veja os [resultados da instalação](NATIVO.md#instalação-física-em-22122026). A recusa e a perda de resposta durante a gravação foram testadas apenas no laboratório virtual. O cliente aceita até três reenvios após recusa explícita de um pacote de dados. Não há reenvio automático por silêncio. A recuperação de uma gravação parcial continua sem validação.

## Atualização da pedaleira

A [página oficial da QME-100](https://www.sonicake.com/pages/matribox-ii-firmware-software-download) lista o firmware 1.3.0 de 03/06/2026. A página identifica o editor como 1.3.0, mas o arquivo de Windows disponível pelo link contém o editor 1.3.1 e as notas de 25/07/2026. A Sonicake disponibiliza o editor para Windows e macOS.

Nos testes com a pedaleira física no Linux, o editor oficial 1.3.1 detectou a unidade com Wine 9.21 e 10.0. A conexão expirou durante a inicialização. Nenhuma transferência de firmware foi iniciada na pedaleira. Para atualizar, use o editor oficial em um sistema compatível e o arquivo da QME-100. A atualização pode alterar ou apagar presets. Preserve também os arquivos originais de IR e NAM.

- Para conferir a versão, abra **GLOBAL → About**. Se já aparecer 1.3.0, a unidade está na versão mais recente publicada na data da consulta.
- Se for anterior, faça backup dos presets e use o editor e o firmware oficiais da QME-100. No Windows 11, consulte primeiro o aviso na página de downloads. Após atualizar, a Sonicake orienta recalibrar o pedal de expressão integrado em **GLOBAL → EXP Calibrate**.
- As [notas do firmware](https://cdn.shopify.com/s/files/1/0100/1950/4185/files/Matribox_II_Firmware_Release_Note_2e13013e-a013-40e8-a338-6410995081f2.pdf?v=1780541705) listam Digi Octa, Gate 3, Leslee, Auto Swell, Ice Delay e Haze. O tempo global mantém o BPM entre presets. As [notas do editor](https://cdn.shopify.com/s/files/1/0100/1950/4185/files/Matribox_II_Software_Release_Note.pdf?v=1780541676) confirmam que o módulo AMP pode carregar capturas NAM e compartilha os espaços de armazenamento com FX2.

## Efeitos da versão 1.3.0

| Bloco | Modelos | Código decimal |
| --- | --- | --- |
| FX1 ou FX2 | Digi Octa | 16777286 |
| NR | Gate 3 | 33 |
| MOD | Leslee ou Auto Swell | 67108906 ou 67108909 |
| DLY | Ice Delay | 184549420 |
| RVB | Haze | 201326613 |

O painel inclui a identificação desses seis modelos mesmo sem XML. Conferimos os 49 campos de controle das sete combinações de modelo e bloco contra o catálogo da versão 1.3.1. **Exportar cópia** habilita o bloco, troca seu identificador e preenche os controles com os valores iniciais. Os outros blocos ficam intactos. Cada cópia parte do preset salvo. Os arquivos gerados foram conferidos localmente e ainda precisam de validação de importação no editor oficial.

Para incluir o catálogo completo na edição portátil pessoal, use `QME_CATALOG="/caminho/absoluto/algorithm.xml" npm run build:qme100 -w @pocket-master/web`. O HTML resultante contém seu XML. Mantenha-o local. Para usar o mesmo catálogo com `npm run dev`, consulte a [configuração do servidor pessoal](../README.pt-BR.md#matribox-ii--qme-100). A cópia importada pelo navegador tem prioridade nas duas versões.

Só marque a confirmação da versão quando **GLOBAL → About** indicar 1.3.0. A opção só aparece quando a leitura por USB também indica 1.3.0. Selecione o canal MIDI e aguarde o fim da leitura. Ao confirmar **Testar na pedaleira**, o painel recarrega a posição, aguarda o eco da seleção, envia a troca de modelo e aguarda a resposta antes de ativar o bloco via CC. Sem resposta, interrompe o teste. A prévia da cadeia continua mostrando o timbre salvo. Confira a pedaleira antes de usar SAVE. O teste ao vivo foi validado em simulação.

## Procedência do OpenSonicX

O [projeto independente de Fernando Bona](https://github.com/fgbona/OpenSonicX) oferece aplicativo Linux e editor web. A [versão 2.2.1](https://github.com/fgbona/OpenSonicX/releases/tag/v2.2.1) tem tag com assinatura verificada pelo GitHub. O projeto lista a Matribox II comum como suporte futuro. A [documentação do protocolo](https://github.com/fgbona/OpenSonicX/blob/main/docs/matribox.md) descreve capturas da comunicação USB MIDI entre o editor oficial e uma **II Pro com firmware 1.2.2 e 240 presets**. A QME-100 tem 198 presets. Este fork mantém separadas as duas implementações do protocolo.

O repositório declara [licença MIT](https://opensource.org/license/mit), que permite modificar e distribuir o código com os avisos de direitos autorais e de permissão. O README credita o catálogo a pocket-master-mcp e PocketEdit. O clone inclui os termos e créditos em [LICENSE](../LICENSE), [NOTICE](../NOTICE) e [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

## Referência MIDI

Usar a tabela MIDI do [manual oficial 1.3.0](https://cdn.shopify.com/s/files/1/0100/1950/4185/files/Matribox_II_Online_Manual_EN_Firmware_V1.3.0.pdf?v=1780542623), páginas impressas 13, 17 e 40–43. Em **GLOBAL → USB Audio**, escolher **6-in/4-out**. O modo 2-in/2-out não transporta MIDI. Em **MIDI**, verificar **MIDI In Source → USB Only** ou **Mixed** e o canal de entrada USB.

| Função | Mensagem MIDI |
| --- | --- |
| Presets 01A a 42C | CC 0 com valor 0, seguido de Program Change de 0 a 125 |
| Presets 43A a 66C | CC 0 com valor 1, seguido de Program Change de 0 a 71 |
| Volume do preset | CC 7 de 0 a 100 |
| Controles rápidos 1, 2 e 3 | CC 16, 18 e 20 de 0 a 100 |
| FX1, FX2, AMP, NR, CAB, EQ, MOD, DLY, RVB e VOL | CC 48 a 57, respectivamente. Valores 0–63 desligam e 64–127 ligam |
| Afinador | CC 58, com os mesmos intervalos de liga/desliga |
| Andamento | CC 68 e 69, com BPM = 128 × CC 68 + CC 69 |
| Tap tempo | CC 70 |

## Próximas etapas

1. Conferir no hardware o afinador, a troca entre 42C e 43A e as respostas dos controles MIDI.
2. Comparar os nomes, as unidades e os limites dos controles com o catálogo do editor oficial para a versão de firmware instalada.
3. Validar a importação e a exportação de `.prst` com amostras oficiais. Antes de habilitar a gravação, definir uma posição de teste, fazer backup, aplicar uma edição reversível e comparar a releitura. Tratar IR e NAM separadamente.
