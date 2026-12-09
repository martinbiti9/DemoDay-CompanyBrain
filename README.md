# Company Brain · The AI First Company

Business game sobre **Second Brain corporativo** (aqui chamado de **Company Brain**). Até quatro mesas (Comercial, Operações, Financeiro e Pós-Vendas) operam a AfroConnect, uma empresa fictícia de kits corporativos, cada uma com uma IA diferente (ChatGPT, Gemini, Claude e Microsoft Copilot). Todas leem e escrevem na mesma fonte: uma pasta no **GitHub, Google Drive, OneDrive** ou no computador. O mediador, no papel de CEO, dá play, conduz as etapas e, no final, abre o **cockpit executivo** para todos.

O jogo pode ser aplicado em eventos, workshops ou em casa.

![Tela de entrada](docs/tela-entrada.jpg)

## Como funciona

1. **O mediador entra com a conta Google corporativa e cria a sala.** O login é pedido só para criar um jogo e ver as partidas salvas da conta. Mesas, telão, sala do mediador, Modo Demo, Live Mode e Jogue em casa abrem sem login. A sala recebe uma chave secreta, que fica no navegador do mediador.
2. **Escolhe onde fica o Company Brain** (GitHub, Google Drive, OneDrive ou pasta local) e clica em **Criar estrutura**: o jogo grava o Manual da empresa (código de verificação `BAOBA-26`), as pastas das mesas, as caixas de entrada e os kits com os prompts.
3. **O jogo gera um código de 6 caracteres por mesa** (e um código de telão). Cada mesa entra com o código ou pelo QR code, em quantos aparelhos quiser. **Mesa sem pessoas vira agente de IA** (veja abaixo), para nenhum processo ficar sem dono.
4. **O mediador dá play.** Todas as telas mudam juntas. Cada mesa recebe a carta da rodada (só ela recebe), as fontes de rodadas anteriores, dois prompts para copiar e a **pergunta que o time decide**. **Em toda etapa as quatro mesas têm o que fazer, e dentro de uma rodada nenhuma mesa depende de outra.**
5. **O time decide no jogo.** O Prompt 1 faz a IA analisar e terminar com as opções; o time escolhe na tela da mesa; o Prompt 2 já sai com a decisão e pede à IA os arquivos da rodada. A decisão fica gravada em `Decisões do time` e aparece no cockpit.
6. **O mediador lança rodadas extras quando quiser**: uma pergunta ou ação nova que todas as mesas executam, entrando agora ou depois da etapa atual.
7. **As IAs produzem e salvam no Company Brain.** O jogo não recebe upload: ele lê a pasta. Se a IA tiver permissão de escrita pelo conector, ela mesma salva; se não, o Guardião da mesa cria o arquivo com o texto que a IA gerou.
8. **O jogo lê a pasta automaticamente**, entende os registros (dados estruturados) e os documentos (dados qualitativos), marca as entregas de cada mesa, calcula indicadores e tira uma foto do painel no fim de cada etapa.
9. **No final, o cockpit executivo aparece para todos**: indicadores, antes e depois, margem por pedido, desempenho das áreas, riscos, as decisões de cada time, aprendizados e a demonstração de RAG "Pergunte ao Company Brain".

![Fonte única](docs/fonte-unica.png)

### As etapas (70 minutos)

**Regra das rodadas:** dentro de uma rodada, cada mesa trabalha sozinha, com a própria carta e com o que já estava no Company Brain quando a rodada começou. O que uma mesa salva numa rodada, as outras usam na seguinte. Assim ninguém espera ninguém, e a integração entre as áreas acontece pela fonte, não pela conversa. O botão "Copiar contexto" entrega à IA só o que existia no início da rodada, e a tela mostra quais fontes de rodadas anteriores a mesa vai usar. Se uma fonte não existir, a mesa segue com a regra do Manual e registra a lacuna.

| Etapa | Min | Comercial | Operações | Financeiro | Pós-Vendas | Aprendizado sobre Company Brain |
|---|---|---|---|---|---|---|
| Abertura | 5 | Mapa da área | idem | idem | idem | Dado, informação e conhecimento |
| Prova 1 | 5 | Prova sem e com Manual | idem | idem | idem | Contexto e grounding |
| Check-in | 3 | Arquivo de check-in | idem | idem | idem | Fonte única, acesso e portabilidade |
| Rodada 1: vender e preparar | 11 | Vende: proposta do cliente âncora e 5 oportunidades | Compra o estoque mínimo (PC-001) | Gera o balanço de abertura e a reserva de caixa | Cria o playbook de onboarding | Entidades, chaves e metadados |
| Rodada 2: negociar e produzir | 11 | Negocia o contrato (multa por atraso) | Produz o que foi vendido na R1 (e recebe o reajuste do fornecedor) | Aprova a compra da R1 e dá parecer das propostas | Faz o onboarding do primeiro cliente | Integração pela fonte |
| Checkpoint do CEO | 3 | Briefing para o CEO | idem | idem | idem | Indicadores e versão vigente |
| Rodada 3: ajustar e expedir | 10 | Revisa o contrato do PED-001 com o custo da R2 | Expede os pedidos aprovados | Revisa o parecer com o custo vigente | Atende o pedido especial e avisa a expedição | Rastreabilidade e citação |
| Rodada 4: entregar, receber e medir | 9 | Fecha a semana comercial | Registra o custo real | Concilia e fecha | Registra entregas e notas | Previsto x realizado; números x histórias |
| Demo Day | 7 | Pitch e notas | idem | idem | idem | Do dado à narrativa com evidência |
| Cockpit | 6 | Próximo passo da área | idem | idem | idem | RAG: recuperar para gerar |

Em cada etapa o time responde a uma pergunta no jogo. Exemplos: "Qual desconto vocês oferecem ao Instituto Horizonte?" (Comercial, R1), "Quantos kits complementares vocês compram agora?" (Operações, R1), "Vocês aprovam o pedido de compra PC-001?" (Financeiro, R2), "O que vocês pedem à cliente no kickoff?" (Pós-Vendas, R2).

### Rodadas extras sob demanda

Na sala do mediador, o painel **Rodadas extras sob demanda** lança uma pergunta ou ação nova a qualquer momento depois do play:

- **Modelos prontos**: pedido urgente (PED-007, com registro que entra no cockpit), movimento do concorrente, auditoria cruzada entre mesas, reclamação de cliente, boato interno e pergunta do CEO. Ou **Em branco**, para escrever a sua.
- **Mesas do alvo**: as mesas escolhidas respondem; as demais avaliam o impacto da situação na própria área (1 risco, 1 ação e 1 pergunta), sem esperar o alvo. Ninguém fica parado e ninguém depende de outra mesa.
- **Pergunta para os times**: cada rodada extra traz a pergunta que cada time responde no jogo (os modelos já vêm com uma).
- **Lançar agora** tira a foto da etapa atual e muda todas as telas; **Colocar depois desta etapa** deixa a rodada na fila.
- A instrução vai para a tela da mesa e para `Caixa de entrada/EXn - título.md`. As entregas usam o prefixo `EXn` (ex.: `EX1 - Pergunta do CEO - Financeiro.md`), aparecem na trilha, nas entregas, na linha do tempo e no cockpit, e os registros de pedidos entram na ordem certa das versões.

![Painel de rodadas extras](docs/rodada-extra-painel.jpg)
![Rodada extra no telão](docs/rodada-extra-telao.jpg)

O pedido âncora conta a história entre as rodadas: proposta com 10% de desconto na R1; na R2, Operações registra o reajuste do fornecedor e a margem cai para **22,22%**, enquanto o Financeiro, sem saber, recomenda com o custo antigo; no checkpoint, o CEO vê os dois números na fonte e marca Revisar; na R3, o Comercial revisa o contrato e a margem volta a **30%**.

### Mesas sem pessoas: agentes de IA

Ao criar a sala, marque as mesas que terão pessoas. Com a opção **Completar as mesas sem pessoas com agentes de IA** (ligada por padrão), cada mesa desmarcada é jogada por um agente. Sem nenhuma mesa marcada, os quatro agentes jogam e o mediador assiste como CEO.

- **Mesma regra das pessoas:** em cada etapa o agente lê a própria carta e as fontes que existiam no Company Brain no início dela, analisa, responde à pergunta do time e salva os artefatos na pasta da mesa. Nada do que outra mesa faz na mesma rodada entra no trabalho dele.
- **Dados sintéticos coerentes:** os registros de pedidos são calculados a partir das fontes (as propostas que a mesa humana salvou, o custo registrado por Operações, as decisões do CEO), para que o processo siga e o cockpit feche certo. Fonte ausente não trava: o agente segue com a regra do Manual e registra a lacuna.
- **Com IA configurada** (`GEMINI_API_KEY`, ou `LLM_PROVIDER`, `LLM_API_KEY` e `LLM_MODEL`), o agente pede à IA o texto dos documentos, com os prompts da mesa e o contexto do Company Brain. Sem IA, usa um gerador sintético. Os registros de pedidos nunca vêm da IA.
- **Onde ver:** no telão, cada mesa com agente mostra o selo "Agente IA", o que está fazendo (lendo, analisando, decidindo, salvando) e as últimas ações; na sala de controle, a mesma atividade e a decisão do agente; no **Grafo**, os arquivos dos agentes aparecem com borda tracejada e o prefixo IA, com filtro por autor. O botão **Mostrar o Grafo no telão** leva o Grafo para o projetor.
- **Troca a qualquer momento:** na Preparação, cada mesa tem os botões **Pessoas** e **Agente IA**. Ligar o agente no meio da etapa faz ele assumir a etapa atual; devolver às pessoas interrompe o agente. Com o jogo pausado, os agentes esperam.
- **Dados sintéticos automáticos:** mesa marcada sem aparelho conectado, ou desmarcada com a opção de agentes desligada, recebe os arquivos sintéticos da AfroConnect na hora, sem passos no telão. No fim de cada etapa, o jogo também completa o que um agente não chegou a entregar. Esses arquivos aparecem no Grafo com a mesma marca de IA.
- `AGENT_STEP_MS` controla o ritmo de cada passo do agente (padrão: 7000 ms).

![Agentes no telão](docs/agentes-telao.jpg)
![Arquivos dos agentes no Grafo](docs/agentes-grafo.jpg)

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

### Conexão direta das IAs (conector MCP, Brain Link e pacote)
Quem declara uma IA no check-in (ou depois, no card **Conectar uma IA à mesa**) recebe três endereços próprios, que só leem o escopo da mesa e expiram no fim do jogo:

- **Conector MCP** (`/mcp/<token>`, Streamable HTTP, sem autenticação): 7 ferramentas (`ler_contexto`, `listar_arquivos`, `ler_arquivo`, `buscar`, `confirmar_checkin`, `enviar_rascunho`, `registrar_decisao`). Rascunhos vão para a Inbox e decisões são propostas: pessoas aprovam.
- **Brain Link** (`/b/<token>`): página para colar na conversa de uma IA que lê a internet.
- **Pacote de contexto** (`/b/<token>?download=1`): arquivo para anexar, funciona em qualquer IA.

A tela do participante mostra o caminho recomendado para a IA escolhida, com o passo a passo: ChatGPT (modo desenvolvedor), Claude, Gemini, Grok, Manus e Muse pelo conector; Copilot pelo Brain Link; DeepSeek pelo pacote. Na Preparação, o painel **4. Conexão direta das IAs** testa o conector de verdade (handshake, ferramentas, leitura e acesso pela internet), entrega um endereço de teste só de leitura e mostra quais IAs de cada mesa já acessaram e por qual caminho.

As IAs na nuvem conectam a partir dos servidores delas, então o conector e o Brain Link exigem o jogo publicado em **HTTPS**. Rodando em `localhost` ou na rede do evento, só o pacote funciona, e as telas avisam isso.

## Formato dos registros

Arquivos com "Registro" no nome alimentam os números. O jogo aceita ponto e vírgula, barra vertical, tabulação, vírgula ou tabela Markdown, valores com `R$`, `%` e vírgula decimal.

````
# Registro | Comercial | R1
```registro
pedido;cliente;qtd;preco;desconto;prazo;status
PED-001;Instituto Horizonte (educação);200;150;10;10;Proposta
```
aprendizado: a chave PED-001 liga o trabalho de todas as áreas
fonte: Carta R1 - Um cliente grande na porta
````

| Área | Colunas |
|---|---|
| Comercial | `pedido;cliente;qtd;preco;desconto;prazo;status` |
| Operações | `pedido;estoque;compra;custo_compra;logistica;previsao;viabilidade;custo_real` |
| Financeiro | `pedido;parecer;recebido;pago` |
| Pós-Vendas | `pedido;contato;dia_entrega;entregues;nota;ocorrencia` |
| CEO (gravado pelo app) | `pedido;decisao;margem_aprovacao` |

Cada área só altera as próprias colunas. Vale a versão mais recente (rodadas R1, R2, R3 e R4, com as rodadas extras logo depois da etapa em que foram lançadas, e depois a data do arquivo). A linha `aprendizado:` de qualquer arquivo das mesas aparece no cockpit.

## IA do jogo (Gemini 4)

Sem configuração, "Pergunte ao Company Brain" recupera os trechos mais relevantes (BM25) e monta o **prompt aumentado** para colar em qualquer IA. Com `GEMINI_API_KEY`, o jogo usa o **Gemini 4 Hydrogen** (`gemini-4-hydrogen`), com perfis de `thinkingLevel` por função. Se o modelo principal estiver indisponível ou atingir limite de cota, a chamada tenta o modelo reserva `GEMINI_FALLBACK_MODEL` (padrão: `gemini-3.1-flash-lite`). Para trocar o modelo, use `GEMINI_MODEL`; para usar Anthropic ou OpenAI, defina `LLM_PROVIDER`, `LLM_API_KEY` e `LLM_MODEL`.

Cada chamada de IA tem instrução e nível de raciocínio de acordo com a função (no Gemini 4 a temperatura é ignorada; quem regula qualidade, tempo e custo é o nível de raciocínio):

| Função | O que a IA faz | Raciocínio |
|---|---|---|
| Pergunte ao Company Brain | Responde como um conselheiro que leu tudo: resposta direta, leitura dos números e do comportamento das áreas, fontes e próximos passos, em tom de conversa. Lê o dossiê completo da partida (indicadores e evolução, pedidos, decisões do CEO e das mesas, entregas, aprendizados, linha do tempo e o texto de todos os documentos), os trechos da busca e as perguntas anteriores da mesma conversa. | alto |
| Inferência de indicadores | Extrai dos documentos, em JSON, os dados de pedidos que faltam nos registros, sem sobrescrever o que foi registrado. | médio |
| Plano B | Organiza o texto colado pela mesa nos arquivos esperados da etapa, sem inventar dados. | médio |
| Agentes das mesas sem pessoas | Escrevem os documentos de trabalho da mesa com dados sintéticos coerentes. | baixo |

## Variáveis de ambiente

Veja `.env.example`. As principais: `PORT`, `PUBLIC_URL`, `LOCAL_BRAINS_DIR`, `ALLOW_LOCAL_ABSOLUTE`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_TENANT`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`, `LLM_BASE_URL`, `AGENT_STEP_MS`, `SCAN_INTERVAL_MS`, `PERSIST`, `DATA_DIR`.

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

Cobrem a leitura dos registros, as contas do cockpit (incluindo o pedido âncora) e as regras de desenho do jogo: toda etapa tem ação, arquivo e pergunta para as quatro mesas; em cada rodada, cada mesa tem uma carta própria, fontes só de rodadas anteriores e nenhum arquivo de outra mesa da mesma rodada. Há também duas partidas completas com pasta local: códigos, play, cartas, decisão do time, contexto do início da rodada, carta silenciosa, decisões do CEO, Plano B, RAG, permissões de download e uma operação com quatro mesas que passa por todas as etapas e por duas rodadas extras. Os testes dos agentes cobrem uma partida só com agentes (que fecha com os mesmos números do jogo), uma partida mista em que os agentes trabalham com o que a mesa humana salvou, fonte ausente, troca entre pessoas e agente no meio da etapa, pausa e o texto escrito por uma IA (simulada no teste).

## Estrutura

```
server/
  index.js        servidor HTTP, Socket.IO, OAuth e downloads
  game.js         etapas, rodadas extras, cartas, decisões dos times, contexto da rodada, fotos e estado por papel
  content.js      textos do jogo: áreas, rodadas, cartas, prompts, perguntas para os times, rodadas extras
  seed.js         Manual e estrutura inicial gravados no Company Brain
  parser.js       leitura tolerante dos registros gerados pelas IAs
  metrics.js      livro de pedidos, indicadores e alertas
  rag.js          indexação, busca BM25 e prompt aumentado
  agents.js       agentes de IA das mesas sem pessoas (leitura, decisão e artefatos sintéticos)
  llm.js          IA opcional do cockpit e dos agentes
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
