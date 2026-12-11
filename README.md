<p><img src="apps/web/src/app/icon.svg" width="48" alt="" /></p>

# Faro · Radar de Licitações

**Sua empresa pode vender para o governo. O Faro encontra onde.** IA que encontra licitações públicas que combinam com a sua empresa, lê o edital inteiro e diz se vale a pena participar.

> 🚧 Em construção — fase 2 concluída (leitura de editais com busca híbrida). Planejamento completo em [docs/PLANEJAMENTO.md](docs/PLANEJAMENTO.md).

## O problema

O governo brasileiro publica milhares de licitações por dia no [PNCP](https://pncp.gov.br), cada uma com editais de dezenas de páginas. Empresas pequenas perdem oportunidades porque não têm gente para ler tudo — e uma exigência escondida na página 47 pode desclassificá-las.

## A solução

| Etapa       | O que acontece                                                                                                                |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Coleta**  | Busca diária das licitações abertas na API pública do PNCP.                                                                   |
| **Triagem** | Filtro por similaridade de embeddings + agente de IA que explica por que a licitação combina com o perfil da empresa.         |
| **Leitura** | O edital é baixado, extraído por página e indexado (RAG com pgvector).                                                        |
| **Análise** | Agente analista preenche uma ficha: prazos, valor, documentos exigidos, riscos e nota de viabilidade — com citação da página. |
| **MCP**     | Servidor MCP para consultar tudo de dentro do Claude.                                                                         |

## Arquitetura

```
apps/
  web/      Next.js (App Router), React, TypeScript, Tailwind
  api/      NestJS — API REST
  worker/   NestJS + BullMQ — filas do pipeline de IA
packages/
  db/       Drizzle ORM + migrações (PostgreSQL + pgvector)
  pncp/     cliente da API pública do PNCP (ritmo, novas tentativas, paginação, download)
  ai/       leitura de PDF, divisão em trechos, embeddings locais e busca híbrida
  shared/   validação de ambiente e tipos compartilhados (Zod)
```

**Stack:** TypeScript · Next.js · NestJS · PostgreSQL + pgvector · Drizzle · Redis + BullMQ · Vitest · Docker · GitHub Actions · Turborepo + pnpm

## Rodando localmente

Pré-requisitos: Node.js 22+, pnpm, Docker.

```bash
pnpm install
cp .env.example .env
pnpm db:up          # PostgreSQL (pgvector) e Redis no Docker
pnpm db:migrate     # aplica as migrações
pnpm dev            # web :3000, API :3001, worker
```

### API

| Rota                                         | O que faz                                                                                                                                              |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /health`                                | Saúde da API, do banco e do Redis                                                                                                                      |
| `GET /licitacoes`                            | Licitações abertas. Filtros: `busca` (sem diferenciar acentos), `uf`, `modalidade`, `valorMin`, `valorMax`, `encerraAte`, `ordem`, `pagina`, `tamanho` |
| `GET /licitacoes/:id`                        | Detalhe com itens, documentos e link para o PNCP                                                                                                       |
| `GET /estatisticas`                          | Totais por UF e modalidade, valor em disputa e última coleta                                                                                           |
| `GET /licitacoes/:id/edital`                 | Situação da leitura do edital (cada documento e quantos trechos)                                                                                       |
| `POST /licitacoes/:id/edital`                | Pede a leitura do edital ao worker                                                                                                                     |
| `GET /licitacoes/:id/edital/busca?q=`        | Busca híbrida no edital: por palavras e por significado, com a página de cada trecho                                                                   |
| `GET /licitacoes/:id/ficha`                  | Ficha do edital gerada pela IA (ou a situação da geração)                                                                                              |
| `POST /licitacoes/:id/ficha`                 | Pede a ficha ao worker (fila `analises`)                                                                                                               |
| `GET /licitacoes/:id/perguntas`              | Histórico do chat com o edital                                                                                                                         |
| `POST /licitacoes/:id/perguntas`             | Chat: `{ "pergunta": "Qual a garantia?" }` → resposta com páginas citadas                                                                              |
| `POST /empresas`                             | Cadastro da empresa (sem senha): devolve a `chave` e dispara o match                                                                                   |
| `GET/PUT /empresas/:chave`                   | Perfil, contador de avisos e situação da busca                                                                                                         |
| `GET /empresas/:chave/oportunidades`         | Licitações que combinam (ou talvez), com o motivo dado pela IA                                                                                         |
| `POST /empresas/:chave/oportunidades/vistas` | Zera o contador do sino                                                                                                                                |
| `GET /documentos/:id/pdf`                    | O PDF lido, para abrir no navegador (`#page=N`)                                                                                                        |

### Coleta

O worker varre todas as licitações com propostas abertas no PNCP ao subir e depois a cada 12 h
(`COLETA_INTERVALO_HORAS`). Cada licitação nova entra numa fila de detalhamento (itens e documentos),
limitada a 2 por segundo para respeitar o servidor público. Desligue em desenvolvimento com `COLETA_ATIVA=false`.

### Leitura de editais (RAG, parte 1)

Ao pedir a leitura de uma licitação, o worker:

1. escolhe os documentos que trazem as regras da compra (edital, termo de referência, anexos) e ignora atas, recursos e propostas;
2. baixa cada um (só de `pncp.gov.br`, até 50 MB) e reconhece o formato pelos primeiros bytes;
3. extrai o texto **página por página** do PDF e detecta PDFs escaneados;
4. divide o texto em trechos de ~1.200 caracteres com sobreposição, cortando em fim de parágrafo ou frase;
5. gera um **embedding** de cada trecho com um modelo local e gratuito (`multilingual-e5-small`, 384 dimensões, via transformers.js);
6. grava os trechos no PostgreSQL com o vetor (pgvector, índice HNSW) e o índice de palavras em português (tsvector, GIN).

A busca combina as duas listas com **Reciprocal Rank Fusion**: "atestado de capacidade técnica" é achado pelas palavras;
"quando eu recebo?" é achado pelo significado, num trecho que fala de "liquidação da despesa".
Cada resultado traz a página, com link para abrir o PDF exatamente nela.

### Análise com IA (fase 3)

Modelo: **Claude Haiku 5.5** (`claude-haiku-5-5`), o mais barato, pela API oficial da Anthropic.

- **Ficha do edital:** o worker relê os PDFs com marcadores `=== documento | página N ===` e pede ao modelo uma
  ficha com **saída estruturada** (esquema Zod): resumo, prazos, documentos exigidos, requisitos, benefício ME/EPP,
  garantia, riscos e nota 0–10. Cada item traz documento e página, e a tela abre o PDF ali. Feita uma vez por edital.
- **Chat com o edital (RAG):** a busca híbrida acha 6 trechos, o modelo responde só com eles e diz quais usou;
  citações inventadas são descartadas. Quando o edital não tem a resposta, ele diz que não encontrou.
- **Custo sob controle:** cada chamada grava tokens e custo em dólar; `IA_LIMITE_DIARIO_USD` (padrão US$ 1) bloqueia
  novas chamadas quando o gasto do dia passa do teto. Custo medido em 5 editais reais: US$ 0,005 a 0,015 por ficha e ~US$ 0,0004 por pergunta. O texto do edital é limitado a ~210 mil caracteres para ficar abaixo de 100 mil tokens, a partir dos quais o Haiku cobra 5x mais.
- **Sem chave, nada é cobrado:** sem `ANTHROPIC_API_KEY` a seção mostra "IA desligada". Os testes usam um modelo falso.

### Match com a empresa (fase 3)

A empresa se cadastra dizendo o que vende, os estados que atende, a faixa de valor, se é ME/EPP e quais
grupos de documentos já tem. O match roda em duas etapas, para quase não gastar:

1. **Filtro por significado (grátis):** cada licitação aberta (objeto + itens) vira um embedding local
   (~27 mil em poucos minutos); o perfil da empresa também. O pgvector traz as 30 mais parecidas no
   estado e na faixa de valor da empresa. A nota do e5 é comprimida (quase tudo acima de 0,80), então o
   filtro vale pela ordem, com um piso de 0,86.
2. **Triagem pelo LLM:** o Haiku lê essas candidatas em lotes de 10 e decide `combina`, `talvez` ou
   `nao_combina`, com o motivo e os itens que a empresa poderia fornecer. Custo medido: **US$ 0,0024
   para 30 licitações**. Na avaliação real, descartou credenciamentos de torno e solda, pavimentação e
   playgrounds que o filtro por significado tinha achado parecidos com "informática".

A cada 30 minutos o worker indexa as licitações novas e compara só elas com cada empresa; o que combina
acende o sino. Na ficha do edital, cada grupo de documentos exigidos mostra se a empresa já tem.

Para ligar: crie uma conta no [Claude Console](https://platform.claude.com), defina um limite de gasto, gere uma chave e
coloque em `ANTHROPIC_API_KEY` no `.env`.

## Scripts

| Comando                        | O que faz                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------------- |
| `pnpm dev`                     | Sobe todos os apps em modo desenvolvimento                                                  |
| `pnpm build`                   | Build de todos os pacotes                                                                   |
| `pnpm test`                    | Testes unitários                                                                            |
| `pnpm test:e2e`                | Testes ponta a ponta (precisa do Docker no ar; usam `TEST_DATABASE_URL` e `TEST_REDIS_URL`) |
| `pnpm lint` / `pnpm typecheck` | Qualidade de código                                                                         |
| `pnpm format`                  | Formata o código com Prettier                                                               |

## Roteiro

- [x] **Fase 0** — Fundação: monorepo, Docker, CI
- [x] **Fase 1** — Coleta de dados do PNCP: varredura das licitações abertas, itens e documentos, API com filtros e telas de listagem e detalhe
- [x] **Fase 2** — Leitura de editais: download, texto por página, trechos, embeddings locais e busca híbrida com citação de página
- [x] **Fase 3** — Análise com IA: ficha estruturada com página de origem, chat com o edital e match empresa × licitação com avisos (Claude Haiku 5.5)
- [ ] **Fase 4** — Avaliação da IA (evals no CI)
- [ ] **Fase 5** — Servidor MCP e alertas
- [ ] **Fase 6** — Lançamento público
