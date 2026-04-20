# Webhook security (SIMPL)

> Source: `docs/kotlin-spring/99-synthesis.md` § 1.2 rule 04 + Apéndice A.5.6 (form 08, form 13 §Q5-Q8).

## Posture

- **No `spring-boot-starter-security`** in `sss` / `rgz` / `rgado`.
- **No `@PreAuthorize` / `@EnableMethodSecurity`** — 0 hits monorepo-wide in the SSS subgraph.
- **No Vault, no Spring Cloud Config, no mTLS.**
- Secrets: env-substituted in `application.yml`.

## `rgz` — Zendesk inbound

- Endpoint: `POST /webhooks/zendesk` (port 8087).
- Verification: HMAC + signature headers + timestamp window. Controller performs the full verification inline (`ZendeskWebhookController.kt#L47-L72`).
- Secret: `rgz.webhook.signing-secret` → env `ZENDESK_WEBHOOK_SIGNING_SECRET`.

## `rgado` — ADO inbound

- Endpoint: `POST /webhooks/ado` (port 8088).
- Verification: Basic Auth + optional IP allowlist + optional timestamp (`AdoWebhookController.kt#L40-L68`).
- Config: `rgado.webhook.username` / `rgado.webhook.password` → env `ADO_WEBHOOK_USERNAME` / `ADO_WEBHOOK_PASSWORD`.

## `sss` — Slack outbound

- Uses incoming webhook URL — `SLACK_WEBHOOK_URL` env-substituted.
- No inbound webhooks.

## Don'ts

- Do not introduce `SecurityFilterChain` / `spring-boot-starter-security` silently. Propose via ADR first.
- Do not move verification out of the controller without replacing it with an equivalent filter/interceptor that ships with a test.
- Do not log full request bodies — they may contain ticket / work-item PII.

## Rule-author reference

- `paradius-cursor-plugin/assets/rules/spring/04-spring-security-and-webhooks.mdc`.
```
