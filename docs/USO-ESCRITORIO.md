# CloseCrab — Uso por uma única pessoa

Este documento descreve o que está pronto para uso estável **por você só** (um único usuário).

---

## O que está pronto

| Item | Estado |
|------|--------|
| **Acesso restrito** | ✅ `TELEGRAM_ALLOWED_CHAT_IDS` com o seu Chat ID = só você usa o bot. |
| **Histórico de conversa** | ✅ Persistido em arquivos (`CONVERSATION_SESSIONS_DIR`), sobrevive a reinício. |
| **Figurinhas e lembretes (cron)** | ✅ Funcionando; uso de figurinhas salvo em JSON. |
| **Persistência dos lembretes** | ✅ Tarefas agendadas em `TASKS_FILE_PATH`; após reinício são reativadas. |
| **Timeout na consulta Qwen** | ✅ `QWEN_QUERY_TIMEOUT_MS` (padrão 5 min); evita requisição travada. |
| **Comando /meuid** | ✅ No Telegram, envie `/meuid` e o bot responde com seu Chat ID. |
| **Reinício automático** | ✅ PM2 (`ecosystem.config.cjs`) e exemplo systemd em `docs/systemd-closecrab.service.example`. |

---

## Como usar

### Descobrir seu Chat ID

No Telegram, abra o bot e envie **`/meuid`**. O bot responde com o Chat ID. Adicione esse valor em `TELEGRAM_ALLOWED_CHAT_IDS` no `.env` (ex.: `TELEGRAM_ALLOWED_CHAT_IDS=123456789`).

### Variáveis opcionais (uma pessoa)

- **`TASKS_FILE_PATH`** — Onde salvar tarefas agendadas (padrão: `./data/tasks.json`).
- **`QWEN_QUERY_TIMEOUT_MS`** — Timeout da consulta em ms (padrão: 300000 = 5 min). Use `0` para desativar.

### Produção (reinício automático)

- **PM2:** `npm run build` e depois `pm2 start ecosystem.config.cjs`.
- **systemd:** Copie `docs/systemd-closecrab.service.example` para `/etc/systemd/system/closecrab.service`, ajuste usuário e caminhos, e use `systemctl enable --now closecrab`.

---

## Resumo

Configure `TELEGRAM_ALLOWED_CHAT_IDS` com o seu Chat ID (use `/meuid` no bot para obtê-lo). Lembretes agendados persistem em arquivo e são reativados após reinício; a consulta ao Qwen tem timeout de 5 min por padrão; PM2 ou systemd garantem reinício automático em servidor.
