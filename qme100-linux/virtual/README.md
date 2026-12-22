# Matribox II virtual no Linux

Este laboratório serve para conferir os comandos que o editor da Sonicake envia a uma QME-100. O editor oficial 1.3.1 roda no Wine e conversa com uma porta ALSA criada dentro de uma máquina virtual. O receptor compara cada pacote com o arquivo 1.3.0 verificado e só então responde. Não existe gravação na memória de uma pedaleira.

## Resultado observado em 22/12/2026

Duas execuções completas sem recusas produziram capturas idênticas, byte a byte. Em cada execução o editor enviou **30.279 mensagens SysEx**, incluindo **30.264 pacotes de dados**. A captura inclui também 30.278 respostas virtuais. O comparador offline aceitou as 60.557 mensagens em ordem. A primeira transferência levou cerca de 145 segundos entre a consulta de identidade e o pedido de reinício, com atraso de 4 ms configurado no receptor. Outras execuções pararam no meio da transferência, inclusive com atraso de 5 ms. O tempo é uma observação desta máquina e não serve para configurar uma atualização física.

| Etapa | Comandos do editor | Comportamento virtual |
| --- | --- | --- |
| Identificação | `01` | Informa QME-100, V1.0.0 e 180 bytes, conforme a consulta física anterior |
| Seções | `7F`, `02` | Valida os IDs 0, 1, 2 e 16 nessa ordem e confere tamanho e contagem |
| Dados | `04` | Confere contador de 7 bits, soma, dados e preenchimento `FF` |
| Fim de seção | `05 7B` | Aceita somente depois de receber toda a seção |
| Encerramento | `07`, `09` | Retorna 12 bytes fictícios de MCU e termina a captura no pedido de reinício |

O editor recomeçou a sondagem de conexão cerca de 15 segundos após o comando `09` no ensaio com a porta mantida aberta. O receptor incluído aqui encerra a porta ao terminar a captura. A aplicação de áudio após o reinício fica fora do ensaio.

### Testes de falha

- **Uma recusa** no pacote 129, quando o contador voltou a zero, provocou o reenvio dos mesmos 368 bytes. Só o pacote aceito conta para o progresso. Em uma execução com essa falha, o envio avançou até 27.241 pacotes aceitos e parou. A causa dessa parada posterior é desconhecida.
- **Silêncio** no pacote 129 interrompeu o fluxo. Não houve reenvio durante a observação. O limite de 45 segundos do receptor é uma escolha local.
- **Recusa contínua** produziu 1.455 recusas consecutivas do mesmo pacote até a interrupção manual do ensaio inicial. Por isso, o receptor de laboratório encerra esse cenário após 16 recusas. O simulador de envio do OpenSonicX mantém seu limite de três reenvios. Nenhum desses dois limites foi atribuído à Sonicake.

O estado inicial, os ACKs, os NAKs e os dados da MCU neste laboratório são simulados. A [instalação física posterior pelo cliente nativo](../NATIVO.md) revelou duas diferenças. A unidade ecoou a seleção da seção e respondeu à consulta de MCU com 21 bytes de quadro, em vez dos 29 simulados. As mensagens enviadas pelo editor continuaram iguais. A recuperação após uma interrupção de gravação continua sem validação. **Este ensaio não valida atualização pelo Wine em uma unidade física.**

## Como conferir sem máquina virtual

Na raiz do projeto com Node.js 22.18 ou superior, use sua própria cópia do [firmware oficial da QME-100](https://www.sonicake.com/pages/matribox-ii-firmware-software-download).

```sh
FW="/caminho/QME-100_FW_USB_V1.3.0.bin"
QME_FIRMWARE="$FW" node --test packages/core/test/qme100-firmware.test.ts
```

O teste compara o SHA-256 dos comandos gerados pelo projeto com o valor medido na execução sem recusas. Ele concatena os 30.279 quadros SysEx completos enviados pelo editor, de `F0 7E 48 01 F7` até `F0 7E 48 09 F7`, incluindo os delimitadores. Exclui respostas, sondagens de conexão e tempos.

```text
a4f011899d49af637f6db8e37e9b1c0a309137d1f1f52f4425cf99f78c01a4bb
```

Se você já tem uma captura bidirecional, compare as mensagens com `node qme100-linux/firmware.mts "$FW" conversa.syx`. Uma captura interrompida deve falhar. A captura contém o firmware. Mantenha-a privada e nunca a reproduza em uma saída MIDI.

## Como repetir com o editor oficial

Use uma **máquina virtual Linux descartável** com nome de máquina `qmelab`. Não encaminhe USB, MIDI, áudio, rede ou dispositivos do computador para a máquina virtual. Não renomeie o computador principal para executar o teste. O nome e a lista de placas são verificações auxiliares. O isolamento depende da configuração da máquina virtual.

1. Prepare a máquina virtual com Node.js 22.18 ou superior, ALSA sequencer, GCC, cabeçalhos de desenvolvimento da libasound, ambiente gráfico e Wine. O ensaio usou QEMU/KVM, Wine 9.21, Xvfb e o editor Matribox II 1.3.1 para Windows sem modificações. A porta do sequenciador precisa estar disponível em `/dev/snd/seq`. Confira se `cat /proc/asound/cards` informa `--- no soundcards ---`.
2. Dentro da máquina virtual, copie o projeto e o arquivo original. Instale o editor oficial em um prefixo separado do Wine e deixe-o fechado. Compile o adaptador e inicie o receptor a partir da raiz do projeto.

```sh
gcc -O2 -Wall -Wextra qme100-linux/virtual/bridge.c -lasound -o qme100-linux/virtual/bridge
FW="/caminho/QME-100_FW_USB_V1.3.0.bin"
node qme100-linux/virtual/pedal.mts "$FW" conversa.syx normal 4
```

3. Aguarde a indicação da porta virtual ALSA. Em outro terminal **da mesma máquina virtual**, abra o editor pelo Wine. O receptor anuncia o modo de atualização e registra a sondagem `0x2002`. No editor, escolha **Update** e selecione a mesma imagem. A captura começa na consulta `01`.
4. Aguarde a validação das quatro seções. O receptor preserva a captura parcial em caso de erro. Use um nome novo a cada execução, pois arquivos existentes são recusados.

O terceiro argumento aceita `normal`, `nak`, `silence` e `refuse`. Os três últimos aplicam a falha no pacote 129. O quarto argumento é o atraso em milissegundos, de 0 a 1000. A ponte cria uma porta com o nome esperado pelo Wine e aceita apenas respostas de estado, identidade, confirmação e MCU. O editor web e o HTML portátil não iniciam a ponte.

O repositório contém apenas o código, os testes e o resumo da medição. Obtenha o editor e o firmware diretamente da Sonicake.
