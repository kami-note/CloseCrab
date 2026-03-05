# Plano de ação: RAG com embedding (inglês só no pipeline)

**Objetivo:** Busca semântica na memória factual. Texto em PT-BR para o usuário; tradução para inglês apenas antes de gerar embeddings (melhor qualidade dos modelos).

---

## 1. Visão do fluxo

### Ao salvar um fato (`save_fact`)
1. IA envia fato em PT-BR (ex.: "Os gatos se chamam Xana, Martinha e Negão").
2. **Traduz** o texto para inglês (ex.: "The cats are named Xana, Martinha and Negão").
3. **Gera embedding** do texto em inglês (vetor).
4. Persiste fato com: `id`, `fact` (PT-BR), `category`, `createdAt`, **`embedding`** (vetor).

### Ao receber mensagem do usuário
1. Usuário manda em PT-BR (ex.: "Quais os nomes dos meus gatos?").
2. **Traduz** a mensagem para inglês (só para embedding).
3. **Gera embedding** da mensagem em inglês.
4. **Busca** no repositório: top-K fatos do chat por similaridade (cosine) ao vetor da mensagem.
5. Injeta os fatos (texto em PT-BR) no prompt da IA.
6. Resto do fluxo igual (histórico, instruções, etc.).

---

## 2. Domínio

### 2.1 Entidade
- **FactualMemoryEntry**: adicionar campo opcional `embedding?: number[]`. Quando presente, o fato participa da busca por similaridade. Fatos antigos sem embedding continuam válidos (fallback para "últimos N" ou inclusão sem ranking).

### 2.2 Portas novas
- **ITranslationService**
  - `translate(text: string, fromLang: string, toLang: string): Promise<string>`
  - Usado: PT-BR → EN ao embedar query e ao embedar fato.
- **IEmbeddingService**
  - `embed(text: string): Promise<number[]>`
  - Texto de entrada deve ser o já traduzido para EN quando quisermos "espaço inglês".
- **Busca por vetor**: pode ficar no repositório ou em porta separada.
  - Opção A: `IFactualMemoryRepository` ganha `searchByVector(chatId, vector, limit): Promise<FactualMemoryEntry[]>` (só retorna fatos que têm `embedding`).
  - Opção B: nova porta `IFactualMemoryVectorSearch` implementada pelo mesmo repositório.
  - Recomendação: **Opção A** para menos interfaces; repositório já tem os fatos, só adiciona um método.

### 2.3 Repositório
- **IFactualMemoryRepository**:
  - `add(chatId, entry)` passa a aceitar entrada com `embedding?: number[]` (opcional). Ao adicionar, o repositório persiste o embedding se vier preenchido.
  - Novo método: `searchByVector(chatId: string, vector: number[], limit: number): Promise<FactualMemoryEntry[]>` — retorna fatos do chat que possuem `embedding`, ordenados por similaridade (cosine) decrescente, até `limit`. Fatos sem `embedding` são ignorados nessa busca.

---

## 3. Aplicação (casos de uso / serviços)

### 3.1 Ao salvar fato (MCP `save_fact` ou caminho que persiste fato)
- Entrada: `fact` (PT-BR), `category` opcional.
- Pipeline:
  1. Traduzir `fact` para EN (se tradução disponível).
  2. Gerar embedding do texto em EN (se embedding disponível).
  3. Chamar `repository.add(chatId, { fact, category, embedding })`.
- Se tradução ou embedding falhar/estiver desativado: salvar só `fact` e `category` (comportamento atual).

### 3.2 Ao montar o prompt (HandleUserMessage ou serviço de contexto)
- **Modo atual (sem RAG):** pega últimos N fatos por `createdAt`, injeta no prompt.
- **Modo RAG (quando tradução + embedding + repositório com searchByVector estiverem disponíveis):**
  1. Traduzir mensagem do usuário (PT-BR → EN).
  2. Gerar embedding da mensagem em EN.
  3. `repository.searchByVector(chatId, vector, limit)` → lista de fatos (PT-BR).
  4. Injeta esses fatos no prompt (e opcionalmente um aviso: "Fatos recuperados por relevância para sua pergunta").
- **Híbrido / fallback:** se RAG falhar ou não houver fatos com embedding, usar "últimos N" como hoje. Se não houver resultados da busca vetorial (ex.: nenhum fato com embedding), usar últimos N.

---

## 4. Infraestrutura

### 4.1 Tradução
- **Porta:** `ITranslationService`.
- **Implementações possíveis:**
  - **Google Cloud Translation API** (free tier): precisa de projeto GCP e chave. `translate(text, 'pt', 'en')`.
  - **LibreTranslate** (self-hosted ou instância pública): API HTTP gratuita; pode pesar no servidor se rodar local.
  - **Adapter de fallback:** se não configurado, `translate` retorna o texto original (sem traduzir); o embedding será do texto em PT-BR (modelos multilíngues ainda funcionam, só que o ganho do "espaço inglês" não existe).
- **Recomendação inicial:** Google Cloud Translation (free tier) ou um adapter que, sem chave, devolve o texto sem alterar (desativa “inglês no pipeline” mas mantém o resto do código).

### 4.2 Embedding
- **Porta:** `IEmbeddingService`.
- **Implementação recomendada (servidor fraco):** API externa.
  - **OpenAI** `text-embedding-3-small`: free tier generoso; dimensão configurável (ex.: 1536 ou menor).
  - **Cohere** ou **Hugging Face Inference**: alternativas com tier gratuito.
- **Contrato:** `embed(text: string): Promise<number[]>`. O texto já virá em inglês quando o fluxo tiver tradução ativa.
- **Sem chave configurada:** adapter que falha ou retorna vazio; o fluxo cai no fallback (sem embedding, usar últimos N).

### 4.3 Repositório de memória factual
- **FileFactualMemoryRepository** (ou o que implementar `IFactualMemoryRepository`):
  - Persistir `embedding?: number[]` em cada entrada no JSON (por chat).
  - Implementar `searchByVector(chatId, vector, limit)`:
    - Carregar todos os fatos do chat que tenham `embedding`.
    - Calcular similaridade de cosseno entre `vector` e cada `embedding`.
    - Ordenar por score decrescente e retornar até `limit` fatos (só os campos de exibição; o vetor não precisa voltar no resultado se não for útil).
  - Para muitos fatos (ex.: > 5k por chat), considerar depois índice externo (ex.: Elasticsearch com `dense_vector`); por ora, kNN em memória após carregar o arquivo do chat é aceitável.

### 4.4 Dimensão do vetor
- Definir uma constante (ex.: 1536 para OpenAI) e validar que todos os embeddings salvos tenham essa dimensão; rejeitar ou não persistir se o serviço retornar dimensão diferente (evita misturar modelos).

---

## 5. Configuração e variáveis de ambiente

| Variável | Obrigatória | Descrição |
|----------|-------------|-----------|
| `EMBEDDING_ENABLED` | Não | `1`/`true`/`yes` ativa pipeline de embedding (tradução + embed + busca vetorial). |
| `EMBEDDING_PROVIDER` | Não | `openai` \| `cohere` \| etc. |
| `EMBEDDING_API_KEY` | Não | Chave da API (ex.: OpenAI). Se vazia, embedding desativado. |
| `EMBEDDING_MODEL` | Não | Ex.: `text-embedding-3-small`. Default conforme provider. |
| `EMBEDDING_DIMENSIONS` | Não | Ex.: 1536. Usado para validação. |
| `EMBEDDING_TOP_K` | Não | Quantos fatos retornar na busca vetorial (ex.: 10). Default 10. |
| `TRANSLATION_ENABLED` | Não | `1`/`true` para traduzir PT-BR → EN antes de embedar. |
| `TRANSLATION_PROVIDER` | Não | `google` \| `libretranslate` \| etc. |
| `GOOGLE_TRANSLATE_API_KEY` | Não | Chave Google Cloud Translation (se provider = google). |

Lógica: se `EMBEDDING_ENABLED` e chave de embedding presentes, usa RAG; senão, mantém "últimos N". Se `TRANSLATION_ENABLED` e chave de tradução presentes, traduz para EN antes de chamar `embed`.

---

## 6. Ordem de implementação (checklist)

- [ ] **Fase 1 – Domínio**
  - [ ] 1.1 Adicionar `embedding?: number[]` em `FactualMemoryEntry`.
  - [ ] 1.2 Criar porta `ITranslationService` (translate).
  - [ ] 1.3 Criar porta `IEmbeddingService` (embed).
  - [ ] 1.4 Estender `IFactualMemoryRepository`: `add` aceita `embedding` opcional; adicionar `searchByVector(chatId, vector, limit)`.

- [ ] **Fase 2 – Infraestrutura base**
  - [ ] 2.1 Implementar `FileFactualMemoryRepository`: persistir e ler `embedding`; implementar `searchByVector` com cosine similarity em memória.
  - [ ] 2.2 Implementar `IEmbeddingService`: adapter OpenAI (ou outro) com `embed(text)`. Tratar falta de chave (retornar vazio ou desativar).
  - [ ] 2.3 Implementar `ITranslationService`: adapter Google Cloud Translation (ou fallback que retorna texto original). Tratar falta de chave.

- [ ] **Fase 3 – Integração no fluxo**
  - [ ] 3.1 Serviço ou pipeline "FactualMemoryRagPipeline": dado (chatId, userMessagePtBr), retorna lista de fatos para injetar (traduz → embed → searchByVector). Com fallback para "últimos N" se embedding/translation falhar ou não configurado.
  - [ ] 3.2 No `HandleUserMessage` (ou no builder de prompt): se RAG ativo, usar FactualMemoryRagPipeline para obter fatos; senão, usar últimos N como hoje. Injetar fatos no prompt como já feito.
  - [ ] 3.3 No MCP `save_fact`: após validar fato, chamar pipeline "traduzir → embed" e passar `embedding` no `add`. Se falhar, salvar sem embedding.

- [ ] **Fase 4 – Config e wiring**
  - [ ] 4.1 Adicionar variáveis de ambiente (env schema + .env.example + README).
  - [ ] 4.2 No composition root (createApp): instanciar Translation e Embedding adapters; criar FactualMemoryRagPipeline; passar para HandleUserMessage e para o factory do MCP (save_fact). Tudo opcional (feature flag por env).

- [ ] **Fase 5 – Testes e ajustes**
  - [ ] 5.1 Testar: salvar fato → verificar que embedding aparece no JSON; mensagem → apenas fatos relevantes no prompt.
  - [ ] 5.2 Documentar no README o fluxo RAG e as variáveis.

---

## 7. Resumo de decisões

| Decisão | Escolha |
|--------|---------|
| Idioma no embedding | Só inglês (traduzir PT-BR → EN antes de embedar). |
| Exibição para usuário | Sempre PT-BR (fato e conversa). |
| Onde traduzir | Na entrada do embedding (query e texto do fato). |
| Fallback | Sem tradução/embedding: texto original + "últimos N" fatos. |
| Vetor no repositório | Campo opcional no mesmo JSON por chat; kNN em memória. |
| Escala futura | Possível trocar para Elasticsearch (ou outro vetor store) sem mudar porta de busca. |

Quando quiser, podemos começar pela Fase 1 (domínio) e seguir na ordem.
