# Radar de Licitações — Planejamento

> Projeto de portfólio full stack com IA como protagonista.
> Documento vivo: atualizar a cada decisão. Última atualização: 2026-12-11.

---

## 1. Visão

O governo publica milhares de licitações por dia, cada uma com editais de 30 a 100 páginas.
Empresas pequenas perdem oportunidades porque não têm gente para ler tudo.

O **Radar de Licitações** usa agentes de IA para:

1. **Encontrar** as licitações certas para cada empresa (a partir de um perfil em texto livre).
2. **Ler o edital** e extrair o que importa: prazos, valor, documentos exigidos, requisitos e riscos.
3. **Dizer se vale a pena** participar (nota + justificativa + o que está faltando).
4. **Responder perguntas** sobre o edital, citando a página.
5. **Ficar acessível de dentro do Claude** por um servidor MCP.

**Objetivo do projeto (para o Igor):** provar para recrutadores domínio de full stack
(Next.js, NestJS, PostgreSQL, filas, Docker, CI/CD) **e** de IA aplicada (RAG, agentes, MCP, avaliação).

---

## 2. Glossário rápido

| Termo                           | Significado                                                                               |
| ------------------------------- | ----------------------------------------------------------------------------------------- |
| Licitação / contratação         | Processo obrigatório pelo qual o governo compra. A API do PNCP chama de "contratação".    |
| Edital                          | PDF com todas as regras da licitação. É o que a IA lê.                                    |
| Termo de referência             | Parte do edital que descreve em detalhe o que está sendo comprado.                        |
| Órgão                           | Quem compra (prefeitura, ministério, hospital...). Identificado pelo CNPJ.                |
| Objeto                          | O que está sendo comprado ("aquisição de notebooks").                                     |
| Valor estimado                  | Quanto o governo estima gastar.                                                           |
| Pregão eletrônico               | Modalidade mais comum: online, disputa de lances, menor preço vence.                      |
| Dispensa                        | Compra simplificada (valores baixos ou casos especiais).                                  |
| Habilitação                     | Fase em que a empresa prova que está apta (documentos).                                   |
| Certidões                       | Comprovantes de regularidade (impostos federais, FGTS, trabalhista).                      |
| Atestado de capacidade técnica  | Declaração de cliente anterior comprovando experiência. Elimina muitas pequenas empresas. |
| ME / EPP                        | Micro e Pequena Empresa: têm benefícios legais (ex.: licitações exclusivas).              |
| SRP / Ata de registro de preços | Preço fechado para compras ao longo de um período.                                        |
| Impugnação / esclarecimento     | Contestação ou dúvida sobre o edital, com prazo antes da disputa.                         |
| PNCP                            | Portal Nacional de Contratações Públicas — nossa fonte de dados.                          |
| Lei 14.133/2021                 | Nova Lei de Licitações, que rege tudo isso.                                               |

---

## 3. Fonte de dados — API do PNCP (verificada em 2026-12-11)

Acesso **público, sem login, sem chave**. Testado ao vivo.

### 3.1 API de Consulta — `https://pncp.gov.br/api/consulta`

Documentação: `https://pncp.gov.br/api/consulta/swagger-ui/index.html`

| Endpoint                                           | Uso no projeto                                                                           | Parâmetros principais (* obrigatório)                                                                        |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `GET /v1/contratacoes/proposta`                    | **Licitações com propostas abertas** (as que ainda dá para participar). Fonte principal. | `dataFinal*`, `pagina*`, `codigoModalidadeContratacao`, `uf`, `codigoMunicipioIbge`, `cnpj`, `tamanhoPagina` |
| `GET /v1/contratacoes/publicacao`                  | Licitações por data de publicação (coleta incremental diária).                           | `dataInicial*`, `dataFinal*`, `codigoModalidadeContratacao*`, `pagina*`, `uf`, ...                           |
| `GET /v1/contratacoes/atualizacao`                 | Licitações alteradas no período (retificações, prazos mudados).                          | igual ao anterior                                                                                            |
| `GET /v1/orgaos/{cnpj}/compras/{ano}/{sequencial}` | Detalhe de uma licitação.                                                                | —                                                                                                            |

- Datas no formato `AAAAMMDD`.
- `tamanhoPagina`: **mínimo 10, máximo 50** (100 retorna erro 400).
- Volume observado: **~20.800 licitações com propostas abertas** no país; só pregões eletrônicos em SP: ~2.700.
- Modalidade `6` = Pregão – Eletrônico (confirmado). Montar a tabela completa de códigos na fase 1.

Campos úteis da resposta: `numeroControlePNCP` (id único), `objetoCompra`, `valorTotalEstimado`,
`modalidadeNome`, `dataAberturaProposta`, `dataEncerramentoProposta`, `orgaoEntidade` (cnpj, razão social),
`unidadeOrgao` (UF, município), `anoCompra`, `sequencialCompra`, `srp`, `situacaoCompraNome`,
`informacaoComplementar`, `linkSistemaOrigem`.

### 3.2 API do PNCP (integração, leitura pública) — `https://pncp.gov.br/api/pncp`

| Endpoint                                                        | Uso                                                                                             |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `GET /v1/orgaos/{cnpj}/compras/{ano}/{sequencial}/arquivos`     | Lista os documentos (edital, anexos) com `titulo`, `tipoDocumentoNome` e `url` de download.     |
| `GET /v1/orgaos/{cnpj}/compras/{ano}/{sequencial}/arquivos/{n}` | Baixa o arquivo (PDF; também pode vir ZIP/DOC).                                                 |
| `GET /v1/orgaos/{cnpj}/compras/{ano}/{sequencial}/itens`        | Itens da compra: descrição, quantidade, valor unitário, **benefício ME/EPP**, material/serviço. |

### 3.3 Cuidados

- A API tem documentação incompleta e instabilidades ocasionais → **retry com backoff**, timeouts, e coleta idempotente (upsert por `numeroControlePNCP`).
- Ser educado com o servidor: limite de requisições por segundo no coletor e cache dos PDFs já baixados.
- Editais podem ser **PDF escaneado** (precisa de OCR), **ZIP** com vários arquivos ou DOC. MVP: tratar PDF com texto; registrar os demais como "não processado" e evoluir depois.

---

## 4. Funcionalidades

### Usuário (empresa)

- Cadastro / login (e-mail ou Google/GitHub).
- **Perfil da empresa em texto livre** + filtros (UFs, faixa de valor, modalidades, é ME/EPP?, documentos que já possui).
- **Feed de oportunidades** ordenado por compatibilidade, com o "porquê" de cada sugestão.
- **Página da licitação:** resumo da IA, nota de viabilidade, checklist de documentos (tem / falta), prazos, riscos, link para o edital.
- **Chat com o edital** (respostas com citação de página).
- **Alertas** por e-mail (e depois Discord/webhook): novas oportunidades e prazos chegando.
- Salvar / descartar licitações (feedback que melhora a triagem).

### Vitrine

- **Modo demonstração** sem login, com 2–3 perfis de empresa prontos (ex.: "TI em SP", "Limpeza no RJ", "Construção no PR").
- **Painel público** de números do sistema: licitações coletadas, editais lidos, custo médio por análise, taxa de acerto nas avaliações.

### MCP

- Servidor MCP para usar no Claude Desktop/Code:
  - tools: `buscar_licitacoes`, `analisar_edital`, `perguntar_ao_edital`, `minhas_oportunidades`
  - resources: licitação e análise como recursos legíveis
  - prompts: "avaliar se vale participar"
- Autenticação OAuth (cada empresa vê só os próprios dados). Publicar no npm.

---

## 5. Agentes de IA

```mermaid
flowchart LR
  A[Coletor<br/>agendado] -->|novas licitações| B[(PostgreSQL)]
  B --> C[Triagem<br/>etapa 1: barata]
  C -->|top candidatas| D[Triagem<br/>etapa 2: LLM]
  D -->|compatível| E[Leitor de edital<br/>baixa + extrai + indexa]
  E --> F[Analista<br/>LLM com saída estruturada]
  F --> G[Feed + alertas]
  E --> H[Chat do edital<br/>RAG com citação]
  B --> I[Servidor MCP]
```

| Agente                | O que faz                                                                                                                                                                                                             | Técnica                                                                                                            |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **Coletor**           | A cada X horas busca licitações novas/alteradas no PNCP e salva.                                                                                                                                                      | Job agendado, paginação, retry, upsert. Sem IA.                                                                    |
| **Triagem (etapa 1)** | Para cada empresa, pré-filtra milhares de licitações por UF/valor/modalidade + **similaridade de embeddings** entre perfil e objeto.                                                                                  | pgvector. Custo quase zero.                                                                                        |
| **Triagem (etapa 2)** | Só nas ~20 melhores por empresa: LLM decide "compatível?" e explica o porquê.                                                                                                                                         | LLM pequeno, saída JSON validada.                                                                                  |
| **Leitor de edital**  | Baixa os arquivos, extrai texto por página, divide em trechos, gera embeddings.                                                                                                                                       | Pipeline em fila; extração PDF; chunking por seção/página.                                                         |
| **Analista**          | Lê o edital (via RAG) e preenche uma ficha estruturada: prazos, valor, documentos exigidos, requisitos técnicos, benefícios ME/EPP, riscos, nota 0–10 com justificativa. Compara com os documentos que a empresa tem. | LLM com **saída estruturada (schema)** + citações de página. Análise feita **uma vez por edital** e reaproveitada. |
| **Chat do edital**    | Responde perguntas livres sobre um edital.                                                                                                                                                                            | RAG híbrido (vetor + palavra-chave), reranking, citação, "não sei" quando não achar.                               |

**Princípio de custo:** filtro barato primeiro, LLM só no que sobra; análise de edital em cache e compartilhada entre empresas.

---

## 6. Avaliação da IA (evals)

Diferencial forte de portfólio. Rodar no CI.

- **Conjunto de ouro:** 20–30 editais reais com a ficha preenchida à mão (prazo, valor, documentos exigidos...).
- **Métricas:**
  - Extração: acerto por campo (% de prazos/valores/documentos corretos).
  - Chat: 50 perguntas com resposta esperada → acerto e **citação correta da página**.
  - Triagem: perfis de teste × licitações rotuladas → precisão e revocação.
- Relatório publicado no README e no painel público. Toda mudança de prompt/modelo roda os evals antes de entrar.

---

## 7. Arquitetura e stack

| Camada          | Escolha                                                                                                       | Por quê                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Monorepo        | pnpm + Turborepo                                                                                              | Front, API, workers e pacotes compartilhados em um repositório.                          |
| Front-end       | Next.js (App Router), React, TypeScript, Tailwind, shadcn/ui                                                  | Base forte do Igor; padrão de mercado.                                                   |
| API             | NestJS (Node.js, TypeScript)                                                                                  | Arquitetura modular, injeção de dependência — muito pedido em vagas.                     |
| Workers         | NestJS + BullMQ (Redis)                                                                                       | Filas: coleta, download, extração, análise, alertas. Retries e concorrência controlada.  |
| Banco           | PostgreSQL + **pgvector** + Drizzle ORM                                                                       | Dados relacionais e vetores no mesmo banco; Drizzle tem suporte nativo a pgvector e SQL. |
| IA              | SDK do provedor de LLM + embeddings                                                                           | Provedor e modelos a decidir (ver §10).                                                  |
| MCP             | SDK oficial de MCP em TypeScript                                                                              | Servidor próprio, com OAuth.                                                             |
| Auth            | Auth.js (NextAuth) ou similar                                                                                 | Login social + e-mail.                                                                   |
| Testes          | Vitest (unit/integração), Playwright (e2e)                                                                    |                                                                                          |
| Qualidade       | ESLint (web), oxlint (Nest), Prettier, GitHub Actions (lint, testes, evals, build)                            |                                                                                          |
| Observabilidade | Logs estruturados, OpenTelemetry; custo/tokens por chamada de IA                                              |                                                                                          |
| Infra           | Docker Compose local; deploy: front na Vercel, API/worker/banco em Railway/Render/Fly (plano gratuito/barato) |                                                                                          |

```
radar-licitacoes/
  apps/
    web/        Next.js
    api/        NestJS (REST)
    worker/     NestJS + BullMQ (coletor, leitor, analista, alertas)
    mcp/        servidor MCP
  packages/
    db/         schema Drizzle + migrações
    shared/     tipos, schemas (zod), utilitários
    ai/         prompts, chamadas de LLM, embeddings, RAG
    pncp/       cliente da API do PNCP
  evals/        conjunto de ouro + scripts de avaliação
  docs/
  docker-compose.yml
```

---

## 8. Modelo de dados (inicial)

| Tabela                  | Principais campos                                                                                                                                                                                                                               |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `licitacao`             | id, numero_controle_pncp (único), orgao_cnpj, orgao_nome, uf, municipio, modalidade, objeto, valor_estimado, abertura_proposta, encerramento_proposta, situacao, srp, link_origem, embedding_objeto (vector), dados_brutos (jsonb), coletado_em |
| `item_licitacao`        | licitacao_id, numero, descricao, quantidade, valor_unitario, beneficio_me_epp, material_ou_servico                                                                                                                                              |
| `documento`             | licitacao_id, tipo, titulo, url, hash, status (pendente/processado/falhou/nao_suportado), paginas                                                                                                                                               |
| `trecho`                | documento_id, pagina, texto, embedding (vector), tsvector (busca por palavra)                                                                                                                                                                   |
| `analise_edital`        | licitacao_id, ficha (jsonb validado), nota, modelo, tokens, custo, criado_em                                                                                                                                                                    |
| `empresa`               | usuario_id, nome, perfil_texto, embedding_perfil, ufs, valor_min/max, modalidades, me_epp, documentos_possuidos                                                                                                                                 |
| `oportunidade`          | empresa_id, licitacao_id, score_similaridade, compativel, justificativa, status (nova/salva/descartada)                                                                                                                                         |
| `conversa` / `mensagem` | chat do edital, com citações                                                                                                                                                                                                                    |
| `uso_ia`                | chamada, modelo, tokens, custo, latência (para painel e limites)                                                                                                                                                                                |

---

## 9. Telas

1. **Landing** — explica o produto + botão "ver demonstração".
2. **Onboarding** — perfil da empresa em texto livre; a IA sugere filtros a partir do texto.
3. **Feed de oportunidades** — cards com objeto, órgão, UF, valor, prazo, nota e "por que combina".
4. **Licitação** — ficha da IA, checklist de documentos, linha do tempo de prazos, riscos, chat do edital lado a lado com o PDF.
5. **Salvas / alertas** — acompanhamento e configurações.
6. **Painel público** — números do sistema e resultado dos evals.

---

## 10. Custos e decisões pendentes

- **Embeddings (decidido na fase 2):** modelo local e gratuito `multilingual-e5-small` (384 dimensões) via transformers.js. Custo zero e nenhum dado sai do servidor; trocar por uma API depois exige só reindexar.
- **Provedor de LLM (decidido na fase 3):** Claude Haiku 5.5 pela API da Anthropic, o mais barato (~US$ 0,007 por ficha). O projeto é uma demonstração de portfólio; teto diário de gasto em `IA_LIMITE_DIARIO_USD`. Triagem por LLM fica para depois.
- **Limites:** análises por dia por empresa; modo demo usa análises já prontas (custo zero por visita).
- **Hospedagem:** começar com planos gratuitos; avaliar quando houver usuários reais.
- **OCR** para editais escaneados: fora do MVP.
- **Nome/marca** do produto e domínio.

---

## 11. Roteiro por fases

### Fase 0 — Fundação (repositório)

- Monorepo, Docker Compose (Postgres+pgvector, Redis), lint/format, GitHub Actions, README inicial.

### Fase 1 — Dados (sem IA)

- Cliente da API do PNCP (`packages/pncp`) com retry e paginação.
- Coletor agendado: propostas abertas + atualizações; upsert; itens e lista de documentos.
- Tela simples listando licitações com filtros (UF, modalidade, valor, prazo).
- **Entregável/post:** "coletei X mil licitações abertas do país — como montei o pipeline".

### Fase 2 — Leitura de editais

- Download, extração de texto por página, chunking, embeddings, busca híbrida.
- Página da licitação com o PDF.

### Fase 3 — Agentes

- Perfil da empresa, triagem em duas etapas, analista com ficha estruturada, feed com justificativa.
- Chat do edital com citação.
- **Post:** "agentes de IA lendo editais".

### Fase 4 — Avaliação e qualidade

- Conjunto de ouro, evals no CI, painel de custo/qualidade.
- **Post:** "como medi a precisão da minha IA".

### Fase 5 — MCP e alertas

- Servidor MCP com OAuth, publicado no npm; alertas por e-mail.
- **Post + vídeo:** Claude Desktop consultando licitações.

### Fase 6 — Lançamento

- Deploy público, modo demo, painel público, README com arquitetura, vídeo curto.
- Post de lançamento no LinkedIn.

---

## 12. Fontes

- Swagger da API de Consulta: https://pncp.gov.br/api/consulta/swagger-ui/index.html
- Manual de Integração do PNCP: https://pncp.gov.br/manual/pt-br/latest/index.html
- Perguntas e respostas PNCP: https://www.gov.br/pncp/pt-br/pncp/perguntas-e-respostas
- Transparência Brasil — desafios técnicos do PNCP: https://transparencia.org.br/downloads/publicacoes/portalnacionaldecontratacoespublicas_recomendacoesedesafiostecnicos.pdf
