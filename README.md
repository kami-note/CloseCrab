# CloseCrab

Bot Telegram integrado ao **Qwen CLI** (SDK `@qwen-code/sdk`) usando **Clean Architecture** e TypeScript.

## Arquitetura

- **Domain**: entidades (`Message`, `QueryResult`) e portas (`IAssistantService`, `IMessagingClient`).
- **Application**: caso de uso `HandleUserMessage` (recebe mensagem → consulta Qwen → envia resposta).
- **Infrastructure**: adaptadores concretos — `QwenAssistantAdapter` (Qwen SDK) e `TelegramClientAdapter` (Telegraf).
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
