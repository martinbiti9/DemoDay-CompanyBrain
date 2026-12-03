# Company Brain · The AI First Company

Business game sobre **Second Brain corporativo** (aqui chamado de **Company Brain**). Até quatro mesas (Comercial, Operações, Financeiro e Pós-Vendas) operam a AfroConnect, uma empresa fictícia de kits corporativos, cada uma com uma IA diferente (ChatGPT, Gemini, Claude e Microsoft Copilot). Todas leem e escrevem na mesma fonte: uma pasta no **GitHub, Google Drive, OneDrive** ou no computador. O mediador, no papel de CEO, dá play, conduz as etapas e, no final, abre o **cockpit executivo** para todos.

O jogo pode ser aplicado em eventos, workshops ou em casa.

![Tela de entrada](docs/tela-entrada.jpg)

## Como funciona

1. **O mediador cria a sala** e recebe uma chave secreta (fica no navegador dele). Não há login.
2. **Escolhe onde fica o Company Brain** (GitHub, Google Drive, OneDrive ou pasta local) e clica em **Criar estrutura**: o jogo grava o Manual da empresa (código de verificação `BAOBA-26`), as pastas das mesas, as caixas de entrada e os kits com os prompts.
3. **O jogo gera um código de 6 caracteres por mesa** (e um código de telão). Cada mesa entra com o código ou pelo QR code, em quantos aparelhos quiser.
4. **O mediador dá play.** Todas as telas mudam juntas. Cada mesa recebe as orientações da sua área, os prompts para copiar, as cartas e briefings que só ela recebe e o aprendizado da etapa. **Em toda etapa as quatro mesas têm o que fazer** e salvam pelo menos um arquivo no Company Brain.
5. **O mediador lança rodadas extras quando quiser**: uma pergunta ou ação nova que todas as mesas executam, entrando agora ou depois da etapa atual.
6. **As IAs produzem e salvam no Company Brain.** O jogo não recebe upload: ele lê a pasta. Se a IA tiver permissão de escrita pelo conector, ela mesma salva; se não, o Guardião da mesa cria o arquivo com o texto que a IA gerou.
7. **O jogo lê a pasta automaticamente**, entende os registros (dados estruturados) e os documentos (dados qualitativos), marca as entregas de cada mesa, calcula indicadores e tira uma foto do painel no fim de cada etapa.
8. **No final, o cockpit executivo aparece para todos**: indicadores, antes e depois, margem por pedido, desempenho das áreas, riscos, aprendizados e a demonstração de RAG "Pergunte ao Company Brain".

![Fonte única](docs/fonte-unica.png)

### As etapas (70 minutos)

Cada etapa tem uma ação para **todas** as mesas. A primeira ação ("Comece já") não depende de ninguém, então nenhuma mesa espera parada; as seguintes usam o que as outras mesas salvaram.

| Etapa | Min | Comercial | Operações | Financeiro | Pós-Vendas | Aprendizado sobre Company Brain |
|---|---|---|---|---|---|---|
| Abertura | 5 | Mapa da área | Mapa da área | Mapa da área | Mapa da área | Dado, informação e conhecimento |
| Prova 1 | 5 | Prova sem e com Manual | idem | idem | idem | Contexto e grounding |
| Check-in | 3 | Arquivo de check-in | idem | idem | idem | Fonte única, acesso e portabilidade |
| Rodada 1 | 14 | Carta A: proposta e registro | Briefing: plano de capacidade e de produção | Briefing: projeção de caixa e parecer | Briefing: ficha do cliente âncora e primeiro contato | Entidades, chaves e metadados |
| Checkpoint do CEO | 3 | Briefing para o CEO | idem | idem | idem | Indicadores e ausência de dado |
| Rodada 2: imprevisto | 7 | Briefing: resposta ao cliente e rascunho de renegociação | Carta B: o custo muda, comunicado de impacto | Sensibilidade de margem e alerta ao CEO | Briefing: pedido especial do PED-004 e ocorrência | Versão e fonte da verdade |
| Rodada 2: negociação | 8 | Carta C: renegociação e registro final | Auditoria da propagação e confirmação ao fornecedor | Política de desconto e parecer revisado | Roteiro de confirmação e mensagens aos clientes | Rastreabilidade e citação |
| Rodada 3 | 10 | Carta D: resumo comercial e pitch | Carta D: expedição, custo real e pitch | Carta D: conciliação, fechamento e pitch | Cartas D e E: entregas, notas e pitch | Previsto x realizado; números x histórias |
| Demo Day | 8 | Notas da mesa e pitch | idem | idem | idem | Do dado à narrativa com evidência |
| Cockpit | 7 | Próximo passo da área | idem | idem | idem | RAG: recuperar para gerar |

### Rodadas extras sob demanda

Na sala do mediador, o painel **Rodadas extras sob demanda** lança uma pergunta ou ação nova a qualquer momento depois do play:

- **Modelos prontos**: pedido urgente (PED-007, com registro que entra no cockpit), movimento do concorrente, auditoria cruzada entre mesas, reclamação de cliente, boato interno e pergunta do CEO. Ou **Em branco**, para escrever a sua.
- **Mesas do alvo**: as mesas escolhidas respondem; as demais recebem uma ação de apoio (ler o que o alvo publicou e registrar uma pergunta e um risco). Ninguém fica parado.
- **Lançar agora** tira a foto da etapa atual e muda todas as telas; **Colocar depois desta etapa** deixa a rodada na fila.
- A instrução vai para a tela da mesa e para `Caixa de entrada/EXn - título.md`. As entregas usam o prefixo `EXn` (ex.: `EX1 - Pergunta do CEO - Financeiro.md`), aparecem na trilha, nas entregas, na linha do tempo e no cockpit, e os registros de pedidos entram na ordem certa das versões.

![Painel de rodadas extras](docs/rodada-extra-painel.jpg)
![Rodada extra no telão](docs/rodada-extra-telao.jpg)

O pedido âncora conta a história: margem de **31,11%** na proposta, **22,22%** depois do reajuste do fornecedor e **30%** depois da renegociação.

### Telas

| Tela | Para quem | Endereço |
|---|---|---|
| Entrada | todos | `/` |
| Mesa | participantes (código da mesa) | `/#/mesa` |
| Sala do mediador | quem criou a sala | `/#/sala` |
| Telão | projetor (código do telão ou o mediador) | `/#/telao` |
| Jogue em casa | público | `/#/casa` |

![Mesa](docs/tela-mesa.jpg)
![Sala de controle](docs/tela-sala-de-controle.jpg)
![Telão](docs/tela-telao.jpg)
![Cockpit](docs/tela-cockpit.jpg)

## Rodar no seu computador

Requer Node.js 18.17 ou mais novo.

```bash
git clone https://github.com/martinbiti9/DemoDay-CompanyBrain.git
cd DemoDay-CompanyBrain
npm install
npm start
```

Abra `http://localhost:3000`. Para as mesas entrarem pela rede local, use o IP do computador (ex.: `http://192.168.0.10:3000`) e defina `PUBLIC_URL` com esse endereço para os QR codes saírem certos.

Para testar sem nenhuma conta, escolha **Pasta local**. Para que as IAs escrevam na nuvem e o jogo leia no seu computador, crie um `.env` com `ALLOW_LOCAL_ABSOLUTE=true` e aponte a pasta local para a pasta sincronizada do Google Drive ou do OneDrive.

## Publicar na internet

Qualquer serviço que rode Node.js com WebSocket serve (Render, Railway, Fly.io, uma VM). O repositório traz `render.yaml` e `Dockerfile`.

1. Publique e anote o endereço HTTPS.
2. Defina `PUBLIC_URL` com esse endereço.
3. Configure os conectores que for usar (abaixo).

O jogo guarda as salas em memória e em `data/rooms.json`. Em planos gratuitos sem disco, uma reinicialização apaga as salas: crie a sala no dia.

## Conectar o Company Brain

### Pasta local
Nada a configurar. As pastas ficam em `LOCAL_BRAINS_DIR` (padrão `./brains`).

### GitHub
1. Crie um repositório privado para o Company Brain (pode ser vazio).
2. Gere um **fine-grained personal access token** com acesso só a esse repositório e permissão **Contents: Read and write**.
3. Na sala, escolha GitHub e informe `dono/repositorio`, a branch e a pasta base.
4. Dê acesso de leitura ao repositório para as contas das mesas. As IAs leem pelo conector do GitHub; a mesa salva os arquivos pelo site do GitHub quando a IA não puder escrever.

### Google Drive
1. No Google Cloud Console, crie um projeto e ative a **Google Drive API**.
2. Configure a tela de consentimento OAuth (tipo Externo, modo de teste) e adicione como usuário de teste a conta que o mediador vai usar.
3. Crie uma credencial **ID do cliente OAuth** do tipo Aplicativo da Web, com o URI de redirecionamento `PUBLIC_URL/auth/gdrive/callback`.
4. Preencha `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` e reinicie.
5. Na sala, escolha Google Drive e clique em **Entrar com Google**. O jogo cria a pasta no Meu Drive; compartilhe essa pasta com as contas das mesas.

O jogo pede o escopo `drive` porque precisa ler arquivos criados pelas IAs e pelas mesas, não só os que ele mesmo criou. Documentos e Planilhas Google criados pelas IAs também são lidos.

### OneDrive
1. No portal do Azure (Microsoft Entra ID), registre um aplicativo com tipos de conta "qualquer diretório e contas pessoais".
2. Em Autenticação, adicione a plataforma Web com o URI de redirecionamento `PUBLIC_URL/auth/onedrive/callback`.
3. Crie um segredo do cliente e adicione as permissões delegadas do Microsoft Graph `Files.ReadWrite`, `User.Read` e `offline_access`.
4. Preencha `MS_CLIENT_ID`, `MS_CLIENT_SECRET` (e `MS_TENANT`, se quiser restringir a um tenant) e reinicie.
5. Na sala, escolha OneDrive e clique em **Entrar com Microsoft**. Compartilhe a pasta criada com as contas das mesas.

### E as IAs das mesas?
Cada mesa conecta a sua IA ao **mesmo** lugar, com a conta que recebeu acesso à pasta, usando o conector ou app de Google Drive, OneDrive ou GitHub disponível no plano. Menus, planos e permissões de escrita variam entre ChatGPT, Gemini, Claude e Copilot: teste na véspera. Quando a IA só consegue ler, a mesa anexa o arquivo ou usa o botão **Copiar contexto** e, para salvar, o Guardião cria o arquivo na pasta. O mediador ainda pode ligar o **Plano B**, que deixa a mesa colar o texto no app para o jogo gravar na pasta.

## Formato dos registros

Arquivos com "Registro" no nome alimentam os números. O jogo aceita ponto e vírgula, barra vertical, tabulação, vírgula ou tabela Markdown, valores com `R$`, `%` e vírgula decimal.

````
# Registro | Comercial | R1
```registro
pedido;cliente;qtd;preco;desconto;prazo;status
PED-001;Instituto Horizonte (educação);200;150;10;10;Proposta
```
aprendizado: a chave PED-001 liga o trabalho de todas as áreas
fonte: Carta A
````

| Área | Colunas |
|---|---|
| Comercial | `pedido;cliente;qtd;preco;desconto;prazo;status` |
| Operações | `pedido;estoque;compra;custo_compra;logistica;previsao;viabilidade;custo_real` |
| Financeiro | `pedido;parecer;recebido;pago` |
| Pós-Vendas | `pedido;contato;dia_entrega;entregues;nota;ocorrencia` |
| CEO (gravado pelo app) | `pedido;decisao;margem_aprovacao` |

Cada área só altera as próprias colunas. Vale a versão mais recente (etapas R1, R2A, R2B e R3, com as rodadas extras logo depois da etapa em que foram lançadas, e depois a data do arquivo). A linha `aprendizado:` de qualquer arquivo das mesas aparece no cockpit.

## IA opcional no cockpit

Sem configuração, "Pergunte ao Company Brain" recupera os trechos mais relevantes (BM25) e monta o **prompt aumentado** para colar em qualquer IA. Para o mediador receber a resposta direto no cockpit, defina `LLM_PROVIDER` (`anthropic` ou `openai`), `LLM_API_KEY` e `LLM_MODEL`.

## Variáveis de ambiente

Veja `.env.example`. As principais: `PORT`, `PUBLIC_URL`, `LOCAL_BRAINS_DIR`, `ALLOW_LOCAL_ABSOLUTE`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_TENANT`, `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`, `SCAN_INTERVAL_MS`, `PERSIST`, `DATA_DIR`.

## Jogue em casa

A página `/#/casa` traz dois caminhos:

- **Só com a sua IA**: baixe o Guia Simule em casa e o kit (Manual, planilha, cartões e cartas, em `public/downloads`). Não precisa deste app.
- **Com o app**: crie uma sala, conecte uma pasta e abra as quatro mesas em abas.

## Segurança e privacidade

- Todos os dados do jogo são fictícios. Não use dados reais nem contas pessoais: crie contas do evento e revogue os acessos depois.
- Tokens do GitHub, Google e Microsoft ficam só no servidor, em `data/rooms.json` (permissão 600). Use `PERSIST=false` para mantê-los só em memória.
- A chave do mediador fica no navegador de quem criou a sala. Os códigos das mesas só dão acesso às orientações e aos arquivos da própria mesa.
- Em servidor público, mantenha `ALLOW_LOCAL_ABSOLUTE=false`.

## Testes

```bash
npm test
```

Cobrem a leitura dos registros, as contas do cockpit (incluindo o pedido âncora), a garantia de que toda etapa tem ação e arquivo para as quatro mesas, e duas partidas completas com pasta local: códigos, play, cartas e briefings por mesa, registros, decisões do CEO, Plano B, RAG, permissões de download e uma operação com quatro mesas que passa por todas as etapas e por duas rodadas extras (uma na fila, outra imediata com registro de pedido).

## Estrutura

```
server/
  index.js        servidor HTTP, Socket.IO, OAuth e downloads
  game.js         etapas, rodadas extras, cartas, leitura do Company Brain, fotos e estado por papel
  content.js      textos do jogo: áreas, etapas, prompts, cartas, briefings, modelos de rodada extra
  seed.js         Manual e estrutura inicial gravados no Company Brain
  parser.js       leitura tolerante dos registros gerados pelas IAs
  metrics.js      livro de pedidos, indicadores e alertas
  rag.js          indexação, busca BM25 e prompt aumentado
  llm.js          IA opcional do cockpit
  providers/      pasta local, GitHub, Google Drive e OneDrive
public/           aplicativo (HTML, CSS e JavaScript sem build) e downloads
test/             testes automatizados
```

## Limitações conhecidas

- Os conectores de Google Drive e OneDrive seguem a documentação oficial das APIs, mas precisam ser testados com as suas credenciais antes do evento. A pasta local e o fluxo completo do jogo são cobertos pelos testes.
- A escrita direta das IAs no Company Brain depende do plano e do conector de cada IA. O jogo funciona com qualquer combinação, porque lê o que estiver na pasta.
- Uma instância do servidor por evento (as salas ficam na memória desse processo).

## Live Mode e grafo

Abra **Live Mode** na entrada do jogo ou acesse `/live`. A apresentação usa a
empresa fictícia AfroConnect e funciona sem criar sala, conectar uma pasta ou
configurar um modelo de IA. O relógio usa meses de 30 dias. Em **1×**, um
minuto equivale a 30 dias simulados. Em **2×**, equivale a 180 dias. A sessão
vai até o dia 360 e pode ser pausada e reiniciada.

Os pedidos passam por proposta, planejamento, decisão, entrega e liquidação
conforme o cenário. A simulação usa as regras de negócio de `server/content.js`
e os mesmos cálculos de `server/metrics.js` que o jogo. Cada registro gera uma
fonte consultável com o índice de `server/rag.js`. Abrir a demonstração em
outra aba cria um relógio independente. Os registros da simulação ficam na
demonstração e não são gravados nas salas nem enviados aos conectores.

O grafo apresenta os registros recentes da demonstração. A busca de
evidências consulta todos os registros gerados até o dia exibido. Na sala do
mediador, a aba **Grafo** usa os arquivos e pedidos daquela sala. Em ambos os
casos, escolha **Departamentos** ou **Processos**, filtre a dimensão e
selecione um nó para seguir suas conexões diretas. As ligações com pedidos
partem dos registros de origem.

O cenário Three.js é carregado apenas na apresentação e usa WebGL 2. Os
controles dos departamentos, o fluxo de eventos, os gráficos e o grafo seguem
disponíveis se o 3D não puder ser inicializado.
