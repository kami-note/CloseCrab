# Audit System

All mutations and sensitive actions are logged to a single append-only audit log.

## Location

- **Directory:** `./data/audit` (override with `AUDIT_DIR`)
- **File:** `audit.jsonl` (one JSON object per line)

## What is logged

### Mutations (data changes)

| Action | Resource | When |
|--------|----------|------|
| `user.create` / `user.update` | user | User repository save (register/approve) |
| `session.append` | conversation_session | User or assistant message added to history |
| `session.mark_read` | conversation_session | Last assistant message marked as read |
| `factual_memory.add` / `factual_memory.remove` | factual_memory | MCP save_fact / remove_fact |
| `task.add` / `task.update_status` / `task.cancel` | task | Cronjob MCP and subagent lifecycle |
| `inbox.push` | inbox | Message pushed to global or chat inbox |
| `config.env_update` | config | MCP update_env_variable (key only, never value) |
| `config.restart_bot` | config | MCP restart_bot |

### Events and errors

| Action | Resource | When |
|--------|----------|------|
| `validation.rejected` | message | Message rejected (e.g. not authorized, empty text) |
| `message.ignored_duplicate` | message | Message skipped (already in recent history) |
| `error.assistant` | message | Assistant processing threw (timeout or generic error) |
| `error.assistant_chunk` | message | Assistant stream returned an error chunk |
| `error.telegram_handler` | telegram | Handler threw while processing a message |
| `error.telegraf_unhandled` | telegram | Telegraf catch (unhandled update error) |
| `error.main_handler` | telegram | main.ts catch when controller.handle() fails |
| `process.uncaught_exception` | process | Node uncaughtException |
| `process.unhandled_rejection` | process | Node unhandledRejection |
| `main.startup_error` | process | main() rejected (e.g. createApp failed) |
| `qwen.is_available_failed` | qwen | isAvailable() threw (e.g. ENOENT, CLI not found) |
| `qwen.auth_failed` | qwen | OAuth retry failed after auth-related error |
| `qwen.query_failed` | qwen | Initial query threw (non-auth error, or after OAuth retry) |

Error details are truncated to 500 characters; no stack traces or secrets are logged.

## Log format (per line)

Each line is a JSON object:

```json
{
  "timestamp": "2025-03-12T14:30:00.000Z",
  "action": "session.append",
  "resource": "conversation_session",
  "resourceId": "123456789",
  "actor": "123456789",
  "details": { "role": "user", "contentLength": 42, "sentAt": 1710246600000 }
}
```

- **actor:** Who triggered the action (`chatId`, `assistant`, `mcp`, or `system`).
- **details:** Extra context; never includes secrets (e.g. env values are not logged).

## Architecture

- **Port:** `IAuditLogger` in `src/domain/ports/IAuditLogger.ts`
- **Implementation:** `FileAuditLogger` in `src/infrastructure/audit/FileAuditLogger.ts`
- **Decorators:** Repositories are wrapped with `Auditing*` decorators that delegate to the real implementation and call the audit logger on mutations. Config MCP receives the same logger and logs env updates and restart.

To add new audit points: inject `IAuditLogger` and call `audit.log({ action, resource, resourceId, actor, details })`.
