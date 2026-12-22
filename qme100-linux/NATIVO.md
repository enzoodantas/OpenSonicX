# Matribox II QME-100 no Linux

O cliente de terminal usa Node.js 22.18 ou superior e a porta MIDI bruta do ALSA. A interface web e o HTML portátil continuam sem acesso à gravação de firmware.

**A gravação é experimental.** Uma Matribox II física passou da versão 1.2.1 para 1.3.0 com este cliente. A recuperação após interrupção durante a escrita continua sem validação. Uma falha pode impedir a inicialização da pedaleira.

## Verificar o arquivo e a conexão

Na raiz do repositório, defina os caminhos da imagem original da [Sonicake](https://www.sonicake.com/pages/matribox-ii-firmware-software-download) e do backup JSON de 198 presets produzido pelo editor.

```sh
FW="/caminho/QME-100_FW_USB_V1.3.0.bin"
BACKUP="/caminho/Matribox-II-198.json"
node qme100-linux/atualizar.mts ensaio "$FW"
```

O ensaio funciona sem USB. Confere o arquivo, transmite as quatro seções a um receptor em memória e compara o SHA-256 dos comandos com a [medição do editor oficial](virtual/README.md). Depois repete a transferência com uma recusa no pacote 129.

Para as etapas com USB, conecte uma única QME-100, salve quaisquer edições pendentes e feche programas que estejam usando a porta. O acesso ao dispositivo MIDI deve estar disponível para o seu usuário.

```sh
node qme100-linux/checar.mts "$FW" "$BACKUP"
```

A conferência consulta a versão e os 198 presets, sem selecionar timbres ou mudar o modo da unidade. Um terceiro caminho opcional salva outra cópia JSON, recusa sobrescrita e confere o arquivo salvo. Diferenças em relação à referência produzem código de saída 1. A cópia inclui os presets e suas referências a outros arquivos. Guarde separadamente os IRs, dados de Clone/NAM e configurações globais. A ausência de referências nos presets não garante que os slots estejam vazios.

## Ensaio com dois reinícios

**O ciclo interrompe o áudio e o MIDI.** Execute somente fora de apresentações e gravações. Deixe o cabo USB e a alimentação conectados. O comando abaixo não seleciona seções nem transmite a imagem.

```sh
node qme100-linux/atualizar.mts ciclo "$FW" "$BACKUP"
```

A versão inicial exigida é 1.2.1. O programa valida a imagem e a biblioteca, executa o ensaio offline e pede a entrada em modo de atualização. Exige a mesma porta física e um endereço USB novo. No bootloader, envia somente a consulta de identidade e o pedido de retorno após conferir o perfil. Em seguida, lê a versão e compara novamente os 198 presets.

Em 22/12/2026, o ciclo físico passou por `84ef:0280`, `84ef:0281` e `84ef:0280`. O bootloader informou QME-100 V1.0.0 e 180 bytes por pacote. O aplicativo voltou a informar 1.2.1. Nomes, ordem e dados dos 12 blocos dos 198 presets coincidiram com o backup antes e depois do ciclo.

## Instalação física em 22/12/2026

O primeiro ensaio de instalação parou na seleção da seção MCU, antes de enviar o cabeçalho ou qualquer pacote de firmware. O bootloader V1.0.0 devolveu a própria seleção. Após confirmar o comportamento e retornar ao modo normal, o cliente passou a aceitar o eco somente para a seção solicitada.

Na execução seguinte, a QME-100 confirmou os 30.264 pacotes, sem recusas. O programa registrou os ecos das seções 0, 1, 2 e 16, confirmações de cabeçalho, dados e encerramento, e uma resposta de 21 bytes à consulta final da MCU. A pedaleira reiniciou com o identificador USB de aplicação.

A primeira verificação após o reinício falhou porque o leitor interpretava os bytes de versão em ordem inversa. O registro `0x1007` traz `00 03 01 00` para 1.3.0. A versão anterior, `01 02 01 00`, mascarava o erro. Após corrigir o leitor, repetimos apenas as consultas. O cliente nativo e o Chrome confirmaram 1.3.0 e os 198 presets sem diferenças nos campos comparados.

Se o envio terminar e apenas a leitura posterior falhar, confira o visor e repita a verificação com `checar.mts`. Não repita a instalação por causa de uma falha de leitura.

## Limites da gravação experimental

O caminho `instalar` em `atualizar.mts` é separado do ciclo. Exige uma referência válida, um caminho novo para outro backup JSON e uma opção explícita de aceitação de risco. Nenhum dos comandos deste guia inicia esse caminho. A instalação pode substituir o banco de presets, IRs e outros dados. Prefira o atualizador oficial em sistema compatível para a instalação em equipamento de uso diário.

O transmissor verifica novamente a imagem e exige o perfil de bootloader observado. Ele espera uma resposta por comando e aceita até três reenvios de um pacote de dados após recusa explícita. A identidade tem limite de 5 segundos e os demais comandos, de 30 segundos. São limites do projeto. Dados pendentes, resposta incompatível, envio parcial, desconexão ou silêncio interrompem a sequência. O programa não tenta continuar de um ponto intermediário nem força reinício após erro de transmissão. A detecção de respostas duplicadas cobre mensagens já disponíveis na leitura ou antes do próximo envio. Os ACKs não identificam o pacote, portanto uma duplicata atrasada pode ser indistinguível da próxima resposta.

Se a transmissão parar, preserve o diagnóstico com seção e contagem. Mantenha alimentação e conexão e procure o [suporte da Sonicake](https://www.sonicake.com/pages/contact). O [guia do Windows 11](https://cdn.shopify.com/s/files/1/0100/1950/4185/files/Windows_11_Stuck_Fix_Optimized.pdf?v=1792404399) trata do driver USB MIDI. Não encontramos nele um procedimento de recuperação de gravação parcial pelo Linux. O ciclo sem escrita não testa essa recuperação.

Após um envio completo, o programa pede o reinício e verifica separadamente a versão 1.3.0 e os presets. Se a versão estiver correta e algum preset mudar, a comparação ainda acusa divergência. Confira o visor em **GLOBAL → About** e recalibre em **GLOBAL → EXP Calibrate** após instalar 1.3.0.

## Testes automatizados

```sh
node --test qme100-linux/native.test.mts
QME_FIRMWARE="$FW" node --test qme100-linux/native.test.mts packages/core/test/qme100*.test.ts
```

Para conferir também uma captura privada do editor 1.3.1 com respostas virtuais e sem recusas, defina `QME_TRACE` com o caminho do arquivo junto com `QME_FIRMWARE`. Os testes usam somente memória e arquivos locais. Não publique as capturas.
