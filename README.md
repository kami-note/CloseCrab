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
```

## Variáveis de ambiente

| Variável             | Obrigatória | Descrição                          |
|----------------------|-------------|------------------------------------|
| `TELEGRAM_BOT_TOKEN` | Sim         | Token do bot Telegram              |
| `QWEN_CWD`           | Não         | Diretório de trabalho do Qwen      |
| `QWEN_MODEL`         | Não         | Modelo Qwen (ex.: `qwen-max`)      |

## Licença

MIT
