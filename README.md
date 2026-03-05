# CloseCrab

Bot Telegram integrado ao **Qwen CLI** (SDK `@qwen-code/sdk`) usando **Clean Architecture** e TypeScript.

## Fluxo

1. Você manda mensagem no Telegram.
2. A mensagem vai para o **inbox da IA**.
3. A IA **lê o inbox via MCP** (ferramenta `read_inbox`) e responde.
4. A resposta é enviada de volta no Telegram.

## Arquitetura

- **Domain**: entidades (`Message`, `QueryResult`, `InboxMessage`, `FactualMemoryEntry`), portas (`IAssistantService`, `IMessagingClient`, `IInboxRepository`, `IFactualMemoryRepository`, `IContextCompressor`).
- **Application**: caso de uso `HandleUserMessage` (mensagem → inbox → query com MCP → resposta); memória factual e compactação de contexto opcionais.
- **Infrastructure**: `QwenAssistantAdapter`, `TelegramClientAdapter`, `InMemoryInboxRepository`, `FileFactualMemoryRepository`, `SimpleContextCompressor`, MCP server do inbox (`createInboxMcpServer`).
- **Interfaces**: `TelegramBotController` liga mensagens do Telegram ao caso de uso.

### Memória factual e compactação de contexto

- **Memória factual**: a IA pode usar as ferramentas MCP `save_fact` e `list_facts` para registrar fatos por chat (preferências, dados mencionados). Esses fatos são injetados no prompt das próximas mensagens, sem depender só do histórico bruto.
- **RAG (embedding)**: com `EMBEDDING_ENABLED=1` e `EMBEDDING_API_KEY` definida, o sistema usa busca por similaridade: a mensagem do usuário (e os fatos ao salvar) podem ser traduzidas para inglês e transformadas em vetores; no prompt entram os fatos mais relevantes para a pergunta em vez dos “últimos N”. Opcionalmente configure `TRANSLATION_ENABLED=1` e `GOOGLE_TRANSLATE_API_KEY` para traduzir PT-BR → EN antes de embedar. Sem chaves, o app continua com fallback “últimos N” e `save_fact` sem embedding.
- **Compactação de contexto**: com `CONVERSATION_COMPRESSION_ENABLED=1`, o sistema carrega mais turnos do histórico e mantém apenas os últimos N completos; os mais antigos viram um bloco de resumo truncado (previsível, sem eliminar informação crítica).

## Pré-requisitos

1. **Node.js** >= 20
2. **Qwen Code**: a partir do SDK `@qwen-code/sdk` 0.1.1 o CLI vem embutido; em versões antigas instale globalmente `@qwen-code/qwen-code` e configure a autenticação conforme a [documentação do Qwen Code](https://qwenlm.github.io/qwen-code-docs/en/users/configuration/auth/).
3. **Token do Telegram**: crie um bot com [@BotFather](https://t.me/BotFather) e defina `TELEGRAM_BOT_TOKEN` no `.env`.

## Instalação

```bash
npm install
cp .env.example .env
# Edite .env e defina TELEGRAM_BOT_TOKEN
```

## Uso

```bash
# Desenvolvimento (watch)
npm run dev

# Produção
npm run build
npm start

# Com reinício automático (PM2)
npm run build && pm2 start ecosystem.config.cjs
```

## Variáveis de ambiente

| Variável                     | Obrigatória | Descrição                                              |
|-----------------------------|-------------|--------------------------------------------------------|
| `TELEGRAM_BOT_TOKEN`        | Sim         | Token do bot Telegram                                  |
| `TELEGRAM_ALLOWED_CHAT_IDS`  | Não         | Chat IDs permitidos (vírgula). **Recomendado em escritório.** |
| `CONVERSATION_SESSIONS_DIR` | Não         | Diretório das sessões (padrão: `./data/sessoes`)       |
| `CONVERSATION_WINDOW_SIZE`   | Não         | Trocas no contexto (padrão: 10)                        |
| `CONVERSATION_COMPRESSION_ENABLED` | Não | `1`/`true`/`yes` ativa compactação (turnos antigos → resumo; últimos N completos) |
| `CONVERSATION_COMPRESSION_KEEP_LAST_FULL` | Não | Turnos a manter completos (padrão: 6) |
| `CONVERSATION_COMPRESSION_MAX_TURNS` | Não | Turnos a carregar para compactar (padrão: 30) |
| `FACTUAL_MEMORY_DIR` | Não | Diretório da memória factual por chat (padrão: `./data/factual-memory`) |
| `FACTUAL_MEMORY_MAX_IN_PROMPT` | Não | Máximo de fatos no prompt (últimos N; padrão: 50). Com milhares, use list_facts paginado. |
| `STICKERS_DIR`              | Não         | Pasta com pacotes de figurinhas (padrão: `./data/stickers/anime-pack`) |
| `STICKERS_USAGE_PATH`       | Não         | JSON de contagem de uso das figurinhas (padrão: `./data/stickers/usage.json`) |
| `QWEN_CWD`                  | Não         | Diretório de trabalho do Qwen                          |
| `QWEN_MODEL`                | Não         | Modelo Qwen (ex.: `qwen-max`)                          |
| `QWEN_QUERY_TIMEOUT_MS`     | Não         | Timeout da consulta em ms (padrão: 300000). 0 = sem timeout |
| `TASKS_FILE_PATH`           | Não         | Arquivo JSON das tarefas agendadas (padrão: `./data/tasks.json`) |
| **RAG (memória com embedding)** | | |
| `EMBEDDING_ENABLED`        | Não         | `1`/`true`/`yes` ativa busca por similaridade (embedding + searchByVector). Sem chave = "últimos N". |
| `EMBEDDING_PROVIDER`        | Não         | Ex.: `openai` (padrão). |
| `EMBEDDING_API_KEY`         | Não         | Chave da API de embedding (ex.: OpenAI). Se vazia, embedding desativado. |
| `EMBEDDING_MODEL`           | Não         | Ex.: `text-embedding-3-small` (padrão). |
| `EMBEDDING_DIMENSIONS`      | Não         | Dimensão do vetor (ex.: 1536). Padrão: 1536. |
| `EMBEDDING_TOP_K`           | Não         | Quantos fatos retornar na busca vetorial (padrão: 10). |
| `TRANSLATION_ENABLED`       | Não         | `1`/`true` para traduzir PT-BR → EN antes de embedar. |
| `TRANSLATION_PROVIDER`      | Não         | Ex.: `google` (padrão). |
| `GOOGLE_TRANSLATE_API_KEY`  | Não         | Chave Google Cloud Translation (se provider = google). Sem chave = texto original. |

Para **uso por uma pessoa** (acesso restrito, persistência de lembretes, etc.), veja [docs/USO-ESCRITORIO.md](docs/USO-ESCRITORIO.md).

## Licença

MIT
