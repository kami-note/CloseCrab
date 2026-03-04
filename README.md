# CloseCrab

Bot Telegram integrado ao **Qwen CLI** (SDK `@qwen-code/sdk`) usando **Clean Architecture** e TypeScript.

## Fluxo

1. Você manda mensagem no Telegram.
2. A mensagem vai para o **inbox da IA**.
3. A IA **lê o inbox via MCP** (ferramenta `read_inbox`) e responde.
4. A resposta é enviada de volta no Telegram.

## Arquitetura

- **Domain**: entidades (`Message`, `QueryResult`, `InboxMessage`), portas (`IAssistantService`, `IMessagingClient`, `IInboxRepository`).
- **Application**: caso de uso `HandleUserMessage` (mensagem → inbox → query com MCP → resposta).
- **Infrastructure**: `QwenAssistantAdapter`, `TelegramClientAdapter`, `InMemoryInboxRepository`, MCP server do inbox (`createInboxMcpServer`).
- **Interfaces**: `TelegramBotController` liga mensagens do Telegram ao caso de uso.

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
| `STICKERS_DIR`              | Não         | Pasta com pacotes de figurinhas (padrão: `./data/stickers/anime-pack`) |
| `STICKERS_USAGE_PATH`       | Não         | JSON de contagem de uso das figurinhas (padrão: `./data/stickers/usage.json`) |
| `QWEN_CWD`                  | Não         | Diretório de trabalho do Qwen                          |
| `QWEN_MODEL`                | Não         | Modelo Qwen (ex.: `qwen-max`)                          |
| `QWEN_QUERY_TIMEOUT_MS`     | Não         | Timeout da consulta em ms (padrão: 300000). 0 = sem timeout |
| `TASKS_FILE_PATH`           | Não         | Arquivo JSON das tarefas agendadas (padrão: `./data/tasks.json`) |

Para **uso por uma pessoa** (acesso restrito, persistência de lembretes, etc.), veja [docs/USO-ESCRITORIO.md](docs/USO-ESCRITORIO.md).

## Licença

MIT
