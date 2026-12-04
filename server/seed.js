// Estrutura e conteúdo inicial que o jogo grava no Company Brain (somente texto, legível por qualquer IA).
const C = require('./content');

const FOLDERS = ['00_Conhecimento', ...C.AREA_KEYS.map(k => C.AREAS[k].pasta), C.CEO_AREA.pasta,
  ...C.AREA_KEYS.map(k => `${C.AREAS[k].pasta}/Caixa de entrada`), ...C.AREA_KEYS.map(k => `${C.AREAS[k].pasta}/Decisões do time`)];

function manual() {
  const reg = (a) => ['```registro', a.colunas.join(';'), '```'].join('\n');
  return `# Manual da AfroConnect
Conhecimento oficial da empresa · empresa fictícia · uso exclusivo no jogo

**Código de verificação: ${C.CODE}** (a IA deve repetir este código para provar que leu o Manual)

## 1. Quem somos
A AfroConnect é uma empresa fictícia que vende kits corporativos personalizados para outras empresas (B2B), com fornecedores de cadeia diversificada e materiais sustentáveis. Objetivos: crescer com rentabilidade, entregar no prazo e encantar o cliente. Valores: transparência, inclusão, colaboração, responsabilidade e foco no cliente.

## 2. Produto e números
| Item | Valor |
|---|---|
| Produto | KIT-01, kit corporativo personalizado |
| Preço de lista | R$150 por kit |
| Custo do kit em estoque | R$80 por kit (estoque já comprado e pago) |
| Compra complementar | R$100 por kit, chega no dia 4 |
| Logística | R$5 por kit |
| Capacidade | 40 kits por dia, por pedido |
| Reserva de estoque | 120 kits para o PED-001; 30 kits para cada pedido de PED-002 a PED-008 |
| Pagamento | 50% na confirmação e 50% na entrega |
| Calendário | dias corridos do jogo (dia 1, dia 2...), não é a hora real |

## 3. Regras da empresa
1. Margem mínima de 30%. Nenhum pedido abaixo disso é aprovado.
2. Desconto até 5%: o Comercial decide. Acima de 5%: só com aprovação do CEO.
3. Pedido Aceito só com: plano Viável de Operações, parecer Recomendo do Financeiro e decisão Aprovado do CEO.
4. Mudou um número depois da aprovação? A aprovação perde a validade e o pedido volta para o CEO.
5. Receita só conta quando o pedido é entregue completo. Entrega parcial não gera receita.
6. Caixa não é resultado: consumir estoque é custo, mas não sai dinheiro (o estoque já foi pago). Compra complementar e logística saem do caixa.
7. Prazo: pedido só com estoque começa no dia 1; se precisar de compra, começa no dia 4.
8. Compra complementar acima de R$5.000 precisa de aprovação do Financeiro antes do pagamento.
9. Tudo é fictício: clientes, valores e e-mails. Não usar dados reais nem enviar mensagens de verdade.

## 4. Como calcular
- Receita prevista = quantidade × preço × (1 − desconto ÷ 100)
- Custo previsto = kits do estoque × 80 + kits comprados × custo da compra + logística
- Margem = (receita − custo) ÷ receita
- Previsão de entrega = dia de início + quantidade ÷ 40 (arredondar para cima). Ex.: 200 kits com compra = dia 4 + 5 = dia 9
- Resultado realizado = receita dos entregues completos − custo real desses pedidos
- Caixa = tudo o que foi recebido − tudo o que foi pago
- Conversão = aceitos ÷ (aceitos + recusados) · Pontualidade = entregues no prazo ÷ entregues

## 5. Quem entrega o quê para quem
| Área | Recebe de | Faz | Entrega | Para |
|---|---|---|---|---|
| Comercial (${C.AREAS.com.pasta}) | Cliente, CEO | cota, negocia, registra o aceite | propostas e status | Operações, Financeiro, Pós-Vendas |
| Operações (${C.AREAS.ops.pasta}) | Comercial, fornecedor | aloca estoque, compra, prazo, executa | plano, custo previsto e real | Financeiro, Comercial, Pós-Vendas |
| Financeiro (${C.AREAS.fin.pasta}) | Comercial, Operações | margem, parecer, caixa | parecer, recebido e pago | CEO, Comercial |
| Pós-Vendas (${C.AREAS.cs.pasta}) | Comercial, Operações, cliente | histórico, acompanhamento, ocorrências, entregas, notas | fichas, contatos, entregas, notas | Cliente, CEO, Comercial |
| CEO (${C.CEO_AREA.pasta}) | as quatro áreas | decide com base no Company Brain | decisões | todas |

## 6. Como o trabalho anda
- A semana é jogada em rodadas. Dentro de uma rodada, cada área trabalha sozinha: usa a própria carta e o que já estava no Company Brain quando a rodada começou.
- O que uma área salva numa rodada, as outras usam na rodada seguinte. Ex.: o Comercial vende na Rodada 1; na Rodada 2, Operações produz o que foi vendido, o Financeiro aprova a compra feita na Rodada 1 e o Pós-Vendas faz o onboarding do primeiro cliente.
- Se uma fonte da rodada anterior não existir, a área segue com a regra deste Manual e registra a lacuna. Ninguém fica parado esperando.
- Em cada etapa, o time de cada área responde a uma pergunta de decisão no aplicativo do jogo. A decisão fica salva na subpasta "Decisões do time" da área.

## 7. Fonte única e divisão de papéis (Humanos x IA)
- Só vale o que está no Company Brain. Conversa com a IA sem gravação é rascunho.
- As pessoas da mesa têm o papel de dialogar sobre os assuntos, validar os números e tomar as decisões humanas.
- O modelo de IA conectado à mesa é o operador responsável por estruturar, manipular e inserir/atualizar os arquivos diretamente na pasta da área no repositório de Second Brain definido na preparação (e encerrar toda resposta com feedback de status para o Piloto).
- Somente se o ambiente da IA não possuir permissão técnica de escrita, o Piloto cola a resposta no Plano B do aplicativo para que a IA do app faça a gravação automática.
- Cada área escreve só na sua pasta.
- Entre áreas, ninguém repassa números de boca: avise "atualizei o PED-001" e a outra área lê na fonte.
- Nome dos arquivos: rodada + tipo + pedido. Ex.: "R1 - Proposta PED-001.md", "R2 - Registro Operações.md". Rodadas: R1, R2, R3 e R4. Rodadas extras do mediador: EX1, EX2...
- Todo documento termina com a linha "fonte:" indicando os arquivos usados.

## 8. Como registrar (dado estruturado)
Cada área publica, nas rodadas em que muda pedidos, um arquivo com "Registro" no nome. Dentro dele, um bloco com cabeçalho e uma linha por pedido, separado por ponto e vírgula. Só entram os pedidos que mudaram. Depois do bloco, uma linha "aprendizado:".

Comercial:
${reg(C.AREAS.com)}
Operações:
${reg(C.AREAS.ops)}
Financeiro:
${reg(C.AREAS.fin)}
Pós-Vendas:
${reg(C.AREAS.cs)}
CEO:
${reg(C.CEO_AREA)}

Valores aceitos: status = ${C.VALORES.status.join(', ')} · viabilidade = ${C.VALORES.viabilidade.join(', ')} · parecer = ${C.VALORES.parecer.join(', ')} · decisao = ${C.VALORES.decisao.join(', ')} · ocorrencia = Sim, Não. Números sem "R$" (ex.: 1000).

## 9. Padrões de documento
- E-mail: assunto claro, saudação, até 4 frases, próximo passo, assinatura da área.
- Proposta: cliente, produto e quantidade, preço, desconto e total, prazo, pagamento, validade de 5 dias.
- Plano de produção: tabela por pedido com estoque, compra, custo, logística, início, previsão e viabilidade.
- Parecer: por pedido, receita, custo, margem, parecer e motivo em 1 frase.
- Comunicado interno: o que mudou, onde ler, quem precisa agir, até quando.
- Ocorrência: o que aconteceu, impacto no cliente, ação, responsável, status.
- Ata de decisão: etapa, decisão por pedido, margem considerada, motivo, próximo passo.
- Pedido de compra: número (PC-001), fornecedor, quantidade, preço, valor total, data de chegada e pagamento.
- Balanço de abertura: caixa, estoque, contas a pagar e patrimônio, com a data.
- Playbook de onboarding: etapas, responsável, mensagem modelo e prazo de cada contato com o cliente.
- Minuta e aditivo de contrato: partes, objeto, quantidade, preço, desconto, prazo, pagamento e cláusulas especiais.

## 10. Glossário
Pipeline: propostas em aberto · Carteira: aceitos e aprovados · Receita realizada: entregues completos · Margem: quanto sobra da receita depois do custo · Caixa: dinheiro que entrou menos o que saiu · Sem dados: ainda não registrado (não é zero) · Company Brain: a memória organizada da empresa, lida por pessoas e IAs · RAG: técnica em que a IA recupera trechos do Company Brain antes de responder.
`;
}

function leiame(roomName) {
  return `# Company Brain AfroConnect
Sessão: ${roomName}

Esta pasta é a **fonte única** da empresa fictícia AfroConnect durante o jogo The AI First Company.
O jogo lê esta pasta para montar o cockpit. Ele só enxerga o que for salvo aqui.

## Estrutura
- 00_Conhecimento: o Manual (regras, números, formato dos registros)
- ${C.AREAS.com.pasta}, ${C.AREAS.ops.pasta}, ${C.AREAS.fin.pasta}, ${C.AREAS.cs.pasta}: documentos e registros de cada mesa
- Caixa de entrada (dentro de cada mesa): a carta de cada rodada, entregue pelo jogo só para a mesa
- Decisões do time (dentro de cada mesa): as respostas do time às perguntas de cada etapa, gravadas pelo jogo
- ${C.CEO_AREA.pasta}: decisões do CEO (gravadas pelo jogo)

## Regras
1. Cada mesa escreve só na sua pasta.
2. Arquivos com "Registro" no nome alimentam os números do cockpit. Use o formato do Manual.
3. Demais arquivos (propostas, e-mails, atas) são o conhecimento qualitativo: a IA do CEO lê tudo no final.
4. As pessoas da mesa focam no diálogo e nas decisões; o modelo de IA conectado é quem manipula e insere os dados diretamente na pasta da mesa neste repositório. Se o ambiente da IA bloquear escrita direta, o Piloto cola o texto no Plano B do aplicativo para gravação automática.
5. Dentro de uma rodada, cada mesa trabalha sozinha com a própria carta e com o que já estava aqui no início dela. O que ela salvar vira fonte das outras mesas na rodada seguinte.
6. Rodadas extras do mediador usam o prefixo EX (ex.: "EX1 - Pedido urgente - Comercial.md").
`;
}

function kitMesa(a, storage) {
  return `# Kit da Mesa ${a.n} · ${a.nome}
IA sugerida: ${a.ia} · Pasta: ${a.pasta}

**Missão:** ${a.missao}

## Prompt de instalação
Cole na conversa da mesa (com o Company Brain conectado ou o Manual anexado):

${C.installPrompt(a, storage)}

## Formato do seu registro
\`\`\`registro
${a.colunas.join(';')}
\`\`\`
aprendizado: (uma frase)

As orientações de cada etapa aparecem no aplicativo do jogo, na tela da sua mesa.
`;
}

function kitCEO() {
  return `# Kit do CEO
As decisões do CEO são gravadas pelo aplicativo do jogo nesta pasta, no formato:
\`\`\`registro
${C.CEO_AREA.colunas.join(';')}
\`\`\`
No final, o cockpit executivo mostra os números, as fotos de cada etapa, os aprendizados das mesas e a busca "Pergunte ao Company Brain" (RAG).
`;
}

function seedFiles(roomName, storage) {
  const files = [
    { path: 'LEIA-ME.md', content: leiame(roomName) },
    { path: '00_Conhecimento/Manual_AfroConnect.md', content: manual() },
    { path: `${C.CEO_AREA.pasta}/_Kit_CEO.md`, content: kitCEO() },
  ];
  C.AREA_KEYS.forEach(k => files.push({ path: `${C.AREAS[k].pasta}/_Kit_Mesa${C.AREAS[k].n}.md`, content: kitMesa(C.AREAS[k], storage) }));
  return files;
}

module.exports = { FOLDERS, seedFiles, manual };
