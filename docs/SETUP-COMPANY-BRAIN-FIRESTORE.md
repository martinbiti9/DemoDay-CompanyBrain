# Setup do Company Brain em banco (Firestore)

Rode estes passos logo depois de publicar a nova versão pelo AI Studio. Leva cerca de 10 minutos, quase todo o tempo esperando o índice vetorial ficar pronto.

O que já vem pronto no código:

- O servidor usa o banco Firestore do próprio app, lido de `firebase-applet-config.json` (`ai-studio-demodaycompanybr-1cd09971-7d2c-4084-8010-9933acdbaf45`, projeto `biti9-performevaluationsummary`).
- No Cloud Run (onde o AI Studio publica), o banco liga sozinho. Fora dele, o servidor usa a memória e avisa que não há persistência.
- Os vetores usam a mesma chave do Gemini que o jogo já usa (`GEMINI_API_KEY`), com o modelo `gemini-embedding-2` em 768 dimensões.

## 1. Abrir um terminal do projeto

O jeito mais simples é o Cloud Shell: console.cloud.google.com, projeto `biti9-performevaluationsummary`, botão do terminal no alto da página. Depois:

```bash
git clone https://github.com/martinbiti9/DemoDay-CompanyBrain.git
cd DemoDay-CompanyBrain
```

## 2. Descobrir o serviço publicado

```bash
gcloud run services list --project=biti9-performevaluationsummary
```

Anote o nome do serviço do jogo e a região (coluna REGION).

## 3. Rodar o script de setup

```bash
SERVICE=<nome do serviço> REGION=<região> bash scripts/setup-company-brain-firestore.sh
```

O script faz duas coisas:

- Pede o índice vetorial da coleção `cbTrechos` (campo `embedding`, 768 dimensões). Se já existir, segue em frente.
- Dá à conta de serviço do jogo o papel `roles/datastore.user`, para o servidor ler e gravar no Firestore.

Para criar só o índice, rode sem `SERVICE` e `REGION`. Quem prefere o Firebase CLI pode usar `firebase deploy --only firestore:indexes`, com o arquivo `firestore.indexes.json` do repositório.

Acompanhe até o índice aparecer como `READY`:

```bash
gcloud firestore indexes composite list --project=biti9-performevaluationsummary --database=ai-studio-demodaycompanybr-1cd09971-7d2c-4084-8010-9933acdbaf45
```

## 4. Publicar as regras do Firestore

O arquivo `firestore.rules` ganhou o bloco `companyBrains`, que fecha as coleções do banco para o navegador (só o servidor acessa). Publique as regras como você já faz, pelo console do Firebase (Firestore > Regras) ou com:

```bash
firebase deploy --only firestore:rules --project biti9-performevaluationsummary
```

## 5. Conferir no jogo

1. Abra o jogo publicado e entre com a conta de administrador.
2. Vá em Admin > Company Brain em banco > **Rodar diagnóstico**. Todos os passos precisam ficar verdes: Projeto e banco, Gravar, Ler, Transação, Índice vetorial, Vetores e Gerar um vetor.
3. Clique em **Criar sala** e siga os passos: Modelo de jogo, Cenário, Mesas e Participação. No passo **Company Brain**, escolha **Banco de dados da plataforma**, modo **Vetorizado**, e crie a sala. O banco já abre conectado na Preparação.
4. Na Preparação, clique em **Criar a estrutura**.
5. Volte ao Admin > Company Brain em banco: a sala aparece com os documentos e os vetores ficando prontos. Use **Teste de recuperação** com uma pergunta do cenário escolhido (na AfroConnect, por exemplo, "qual a margem mínima para aprovar um pedido?").
6. Repita com um cenário de cada modo de jogo (AfroConnect, Ubuntu Pay e Griô) se quiser conferir as três estruturas de pastas.

## Variáveis opcionais no Cloud Run

Nenhuma é obrigatória. Use só se precisar mudar o padrão (Cloud Run > serviço > Editar e implantar nova revisão > Variáveis):

| Variável | Para quê | Padrão |
| --- | --- | --- |
| `COMPANY_BRAIN_DB` | `firestore` ou `memoria` | `firestore` no Cloud Run |
| `FIRESTORE_DATABASE_ID` | Outro banco Firestore | o de `firebase-applet-config.json` |
| `COMPANY_BRAIN_EMBED_MODEL` | Outro modelo de vetores | `gemini-embedding-2` |
| `COMPANY_BRAIN_EMBED_DIM` | Outra dimensão (refaça o índice com o mesmo valor) | `768` |
| `GRAVACAO_EXPIRA_MS` | Prazo para o piloto confirmar uma gravação | 30 minutos |

## Se algo falhar no diagnóstico

| Passo com erro | Causa provável | O que fazer |
| --- | --- | --- |
| Projeto e banco mostra `(default)` | O container não tem `firebase-applet-config.json` | Defina `FIRESTORE_DATABASE_ID` com o id do banco |
| Gravar ou Ler com `PERMISSION_DENIED` | Conta de serviço sem acesso | Rode o passo 3 com `SERVICE` e `REGION` |
| Índice vetorial | Índice ainda sendo criado ou com outra dimensão | Espere ficar `READY`; confira se a dimensão é 768 |
| Vetores ou Gerar um vetor | Sem `GEMINI_API_KEY` ou modelo indisponível | O modo Texto funciona; ajuste a chave ou `COMPANY_BRAIN_EMBED_MODEL` |

Sem o índice vetorial, o jogo não para: a busca por significado é feita no servidor, e o painel do admin mostra "Índice vetorial ausente".

## O que fica onde

| Coleção | Conteúdo |
| --- | --- |
| `companyBrains/{brainId}` | Modo, manifesto dos arquivos, contadores e estado da auditoria. O id é `sala-<id da sala>` |
| `.../cbDocs/{docId}` | Versão vigente de cada arquivo |
| `.../cbDocs/{docId}/cbVersoes` | Histórico completo, com autor, via e quem confirmou |
| `.../cbTrechos` | Índice de busca (texto e vetor), derivado e reconstruível pelo botão Reindexar |
| `.../cbAuditoria` | Trilha encadeada por hash: gravações, leituras pelo conector, confirmações, reversões e ações do admin |

Retenção: nada é apagado sozinho. O admin define quantos dias sem uso marcam um Company Brain para revisão, e o expurgo só roda depois de uma exportação nas últimas 24 horas e da confirmação escrita `EXPURGAR <brainId>`. A trilha de auditoria continua guardada.
