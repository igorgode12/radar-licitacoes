# Radar de Licitações

Agentes de IA que encontram licitações públicas para a sua empresa, leem o edital inteiro e dizem se vale a pena participar.

> 🚧 Em construção — fase 1 concluída (coleta de dados do PNCP). Planejamento completo em [docs/PLANEJAMENTO.md](docs/PLANEJAMENTO.md).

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
  pncp/     cliente da API pública do PNCP (ritmo, novas tentativas, paginação)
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

| Rota                  | O que faz                                                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /health`         | Saúde da API, do banco e do Redis                                                                                                                      |
| `GET /licitacoes`     | Licitações abertas. Filtros: `busca` (sem diferenciar acentos), `uf`, `modalidade`, `valorMin`, `valorMax`, `encerraAte`, `ordem`, `pagina`, `tamanho` |
| `GET /licitacoes/:id` | Detalhe com itens, documentos e link para o PNCP                                                                                                       |
| `GET /estatisticas`   | Totais por UF e modalidade, valor em disputa e última coleta                                                                                           |

### Coleta

O worker varre todas as licitações com propostas abertas no PNCP ao subir e depois a cada 12 h
(`COLETA_INTERVALO_HORAS`). Cada licitação nova entra numa fila de detalhamento (itens e documentos),
limitada a 2 por segundo para respeitar o servidor público. Desligue em desenvolvimento com `COLETA_ATIVA=false`.

## Scripts

| Comando                        | O que faz                                                                        |
| ------------------------------ | -------------------------------------------------------------------------------- |
| `pnpm dev`                     | Sobe todos os apps em modo desenvolvimento                                       |
| `pnpm build`                   | Build de todos os pacotes                                                        |
| `pnpm test`                    | Testes unitários                                                                 |
| `pnpm test:e2e`                | Testes ponta a ponta (precisa do Docker no ar; usam o banco `TEST_DATABASE_URL`) |
| `pnpm lint` / `pnpm typecheck` | Qualidade de código                                                              |
| `pnpm format`                  | Formata o código com Prettier                                                    |

## Roteiro

- [x] **Fase 0** — Fundação: monorepo, Docker, CI
- [x] **Fase 1** — Coleta de dados do PNCP: varredura das licitações abertas, itens e documentos, API com filtros e telas de listagem e detalhe
- [ ] **Fase 2** — Leitura de editais (extração + RAG)
- [ ] **Fase 3** — Agentes de triagem e análise
- [ ] **Fase 4** — Avaliação da IA (evals no CI)
- [ ] **Fase 5** — Servidor MCP e alertas
- [ ] **Fase 6** — Lançamento público
