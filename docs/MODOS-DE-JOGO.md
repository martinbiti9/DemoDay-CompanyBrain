# Modos de jogo e criação da sala

A sala é criada em seis passos, todos antes de qualquer pessoa entrar. As pessoas só aparecem depois, pelo código de cada mesa e pelo check-in.

| Passo | O que se escolhe |
|---|---|
| 1. Modelo de jogo | Empresa integrada, Fábrica de software ou Área em foco |
| 2. Cenário | A empresa da partida, entre os cenários públicos daquele modo |
| 3. Mesas | Quais mesas terão pessoas e quais serão jogadas por agente de IA (ou dados sintéticos) |
| 4. Participação | Um aparelho por mesa (o grupo joga junto) ou cada pessoa no seu aparelho, com o limite de pessoas e de IAs por mesa |
| 5. Company Brain | Banco de dados da plataforma (já conectado ao criar) ou Drive, GitHub, OneDrive e pasta, conectados na Preparação |
| 6. Revisar | Nome da sessão, nome do papel de direção e a mesa que substitui a direção |

## Os três modos

| Modo | Para quê | Cenário de exemplo | Mesas |
|---|---|---|---|
| Empresa integrada | Áreas diferentes de uma empresa trabalham com a mesma fonte e a direção decide com evidência | AfroConnect (4 mesas) e Sankofa Projetos (5 mesas) | Comercial, Operações, Financeiro, Pós-Vendas (AfroConnect); Comercial, Entrega de projetos, Pessoas e alocação, Financeiro, Sucesso do cliente (Sankofa) |
| Fábrica de software | Um time de produto e engenharia leva uma entrega do pedido à produção, com segurança e qualidade | Ubuntu Pay (7 mesas) | PO, Arquitetura, Desenvolvimento, Infraestrutura, Segurança, Teste e qualidade, Sustentação |
| Área em foco | Um departamento visto por dentro, cada mesa uma função da mesma área | Griô Software, área comercial (8 mesas) | Marketing, Hunter, SDR, Closer, AM, CSM, CS, RevOps |

O modo vem do próprio cenário. Um cenário importado no Admin entra no modo que o tipo dele indica (software vai para Fábrica de software; "área única" ou departamento vai para Área em foco; o resto é Empresa integrada).

## Como o motor joga um cenário

- **Mesas, pastas, Manual, cartas e prompts** saem do cenário. O código do Manual de cada empresa (por exemplo UBUNTU-26) vale no check-in da IA.
- **Registros**: cada mesa grava `R<n> - Registro <mesa>.md` com as colunas dela, sempre com a chave do objeto de trabalho (HIS-001, LEAD-001...).
- **Cockpit do cenário**: indicadores pelas fórmulas do Manual no estado da partida (antes ou depois da virada), regras atendidas ou violadas, decisão que as regras indicam, decisão registrada pela direção e a conferência de cada mesa, rodada a rodada, contra o gabarito.
- **Direção**: o mediador (ou a mesa substituta) registra uma linha por chave, com as colunas da direção do cenário.
- **Mesas sem pessoas**: o agente de IA ou o modo sintético grava exatamente o que o gabarito espera, para nenhum processo ficar sem dono.
- **Telão**: até 8 mesas numa tela de projetor, sem rolagem.

## Partidas salvas

A partida de cenário é salva na nuvem com as mesas do cenário, os limites de participação e um resumo do cockpit. Tudo cabe nos campos que as regras do Firestore já aceitam, então não é preciso publicar regras novas por causa dos modos de jogo.
