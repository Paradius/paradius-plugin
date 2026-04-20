# OVERVIEW — SIMPL Kotlin+Spring ecosystem

> Source: `docs/kotlin-spring/99-synthesis.md` Apéndice A (forms 06, 07, 08, 09, 10, 11). Dates: 2026-04-18. Treat this as the onboarding-grade map for every `kotlin-spring-*` role.

## 1. Topology (SSS subgraph)

```mermaid
flowchart LR
  subgraph ext [Externos]
    ADO[ADO webhooks]
    ZD[Zendesk webhooks]
    ADOAPI[ADO REST API]
    ZDAPI[Zendesk REST API]
    SLACK[Slack incoming webhook]
  end
  subgraph apps [Apps Spring Boot]
    rgado[rgado]
    rgz[rgz]
    sss[sss]
  end
  subgraph libs [Bibliotecas]
    srg[simpl-rest-gateway]
    srd[simpl-rest-delivery]
  end
  subgraph t1 [Tier 1 — núcleo compartido]
    scm[simpl-core-models]
    ssk[simpl-spring-kafka]
    ssr[simpl-spring-redis]
    ssm[simpl-spring-mqtt]
    sst[simpl-spring-testing]
  end
  KAFKA[(Kafka private-broker)]
  REDIS[(Redis)]
  ADO -->|POST /webhooks/ado| rgado
  ZD -->|POST /webhooks/zendesk| rgz
  rgado -->|publica eventos| KAFKA
  rgz -->|publica eventos| KAFKA
  KAFKA -->|consume eventos| sss
  KAFKA -->|comandos| rgado
  KAFKA -->|comandos| rgz
  rgado -->|DeliveryClientPort.enqueue| srd
  rgz -->|DeliveryClientPort.enqueue| srd
  srd -->|outbox| REDIS
  srd -->|HTTP saliente| ADOAPI
  srd -->|HTTP saliente| ZDAPI
  rgado -.->|implementation| srg
  rgz -.->|implementation| srg
  srg -->|api| srd
  sss -->|estado tickets| REDIS
  sss -->|notificación| SLACK
```

## 2. Tier 1 vs Tier 2 inventory

| Module | Tier | Type | Role | Tier-1 deps |
|---|---|---|---|---|
| `simpl-core-models` | 1 | `java-library` (Kotlin, no Spring) | Domain models | (root) |
| `simpl-spring-kafka` | 1 | lib + `plugin.spring` | Kafka wrapper; ports `*PublisherPort`/`*ConsumerPort` | `api(:simpl-core-models)` |
| `simpl-spring-redis` | 1 | lib + `plugin.spring` | Redis SDK + entity repos | `api(:simpl-core-models)` |
| `simpl-spring-mqtt` | 1 | lib + Spring Integration MQTT | Paho v5 wrapper (NOT in SSS subgraph) | `implementation(:simpl-core-models)` |
| `simpl-spring-testing` | 1 | lib + `java-test-fixtures` | Consolidated BOM + Testcontainers + Mockito + Konsist | — |
| `simpl-rest-gateway` | 1 | lib (no auto-config) | Shared JVM utilities for gateways | `api(:simpl-rest-delivery)` |
| `simpl-rest-delivery` | 1 | lib + auto-config | Redis-ZSET + Lua HTTP outbox; 4 ports | (independent) |
| `rest-models-zendesk` | 1 | lib (Jackson DTOs) | Zendesk API projection | (Jackson only) |
| `rest-models-ado` | 1 | lib (Jackson DTOs) | ADO API projection | (Jackson only) |
| `:sss` | 2 | Spring Boot app | Orchestrator — Kafka→Redis→Slack | core-models, spring-kafka, spring-redis |
| `rgz` | 2 | Spring Boot app | Zendesk webhook gateway | core-models, spring-kafka, rest-models-zendesk, rest-gateway |
| `rgado` | 2 | Spring Boot app | ADO webhook gateway | core-models, spring-kafka, rest-models-ado, rest-gateway |

Other monorepo modules (`urs`, `pop`, `rvs`, `nvs`, `avs`, `lvs`, `cvs`, `its`, `ras`) consume `simpl-spring-mqtt` under a different subgraph — not part of the SSS path.

## 3. Flow: HTTP inbound (webhooks)

- `rgz`: `POST /webhooks/zendesk` → HMAC + timestamp verification via `rgz.webhook.signing-secret` → Kafka publish (`ZendeskCommentReceivedPublisherPort`, `ZendeskTicketUpdatedPublisherPort`) → dedup via `StringRedisTemplate.setIfAbsent("rgz:dedup:comment:<id>", 5m)`. Port 8087.
- `rgado`: `POST /webhooks/ado` → Basic Auth + optional IP allowlist + optional timestamp → Kafka publish (`AdoWorkItemCreatedPublisherPort`, `AdoWorkItemUpdatedPublisherPort`, `AdoCommentReceivedPublisherPort`) → dedup via `"ado:dedup:<sub>:<rev>"`. Port 8088.

## 4. Flow: HTTP outbound (Redis outbox)

1. `DeliveryClientPort.enqueue(method, url, headers, body, correlationId, operationType, groupId)` → `SimplDeliveryClient`.
2. `DeliveryOutboxPort.save` → `RedisDeliveryOutboxAdapter` → Lua `saveScript`.
3. `SimplDeliveryWorker.processDue` polls (**requires `@EnableScheduling` in the app**); atomic claim via Lua `tryClaim`.
4. Circuit breaker is **in-process** by `groupId` (`ConcurrentHashMap`, not distributed).
5. `SimplHttpDeliveryExecutor` uses `RestTemplate` with `connectTimeoutMs=10_000`, `readTimeoutMs=30_000`; HTTP outcome: `2xx`→success, `4xx`→`PermanentFailure`, `429`+`5xx`→`Retry`.
6. Retry via `BackoffCalculator` (exponential + full jitter); `maxAttempts`/`baseDelayMs`/`maxDelayMs` in `SimplDeliveryProperties.Retry`.
7. **At-least-once semantics** — `resetStaleEntries` reclaims `SENDING` > `staleTimeoutMs`. External APIs must be idempotent.
8. Outcomes fan out via `DeliveryListener` callbacks (`onDelivered`, `onPermanentFailure`, `onExhausted`); `simpl-rest-gateway` ships `GatewayDeliveryOutcomeHandler` as the extensible base.

## 5. Flow: Kafka

- Topic constants centralized in `simpl-spring-kafka/.../PrivateTopics.kt` (`internal` constants, families `puls.support.zendesk.*`, `puls.support.ado.*`, `puls.support.ticket.*`). Services **never** inline topic strings.
- Group-id = service name (`rgz`/`rgado`/`sss`) in `application.yml`.
- Serialization: **JSON via Jackson** — producer `JsonSerializer` (isAddTypeInfo=false) + consumer `ByteArrayDeserializer` + `BytesJsonMessageConverter`. No Avro/Protobuf in monorepo.
- Error handler: `ConcurrentKafkaListenerContainerFactory.setCommonErrorHandler(SimplSpringKafkaExceptionHandler)` → `DefaultErrorHandler` + `FixedBackOff(5000ms, 3)`.
- **No DLQ** — `DeadLetterPublishingRecoverer` 0 hits in `simpl-spring-kafka` (synthesis D7 open). Errors surfaced via `ExceptionHandlerPort` to the app.
- `@KafkaListener` **lives only inside `simpl-spring-kafka.internal.*`**; apps inject `*PublisherPort`/`*ConsumerPort`.

## 6. Flow: Redis (three uses)

1. **`simpl-spring-redis` SDK** for domain entities (consumed by `sss`); namespace `simpl-redis.connectors.{primary,rms,rms-replica}.*`; ports in `com.simplautomation.io.redis.ports.{primary,rms}.{readers,writers}`.
2. **Raw `StringRedisTemplate`** for dedup/idempotency in gateways; namespace `spring.data.redis.*`.
3. **Raw `StringRedisTemplate` + Lua scripts** for HTTP outbox in `simpl-rest-delivery`; keys `<keyPrefix>:rest-delivery:*`. **Incompatible with Redis Cluster** for multi-slot keys (synthesis D5 open).

## 7. Security posture (SSS subgraph)

- **No `spring-boot-starter-security`** in `sss`/`rgz`/`rgado`.
- Webhook authn is **in-controller** (HMAC for Zendesk, Basic + IP allowlist for ADO).
- Secrets: env-substituted in `application.yml` (`ZENDESK_WEBHOOK_SIGNING_SECRET`, `ADO_WEBHOOK_*`, `SLACK_WEBHOOK_URL`).
- **No Vault, no Spring Cloud Config, no mTLS.**

## 8. Observability posture

- Actuator on apps (`management.endpoints.web.exposure.include: health,info,metrics` in gateways; `:sss` only health).
- Micrometer API direct (`MeterRegistry`, `simpl.delivery.*` counters, `GatewayMetrics`).
- **No `micrometer-registry-prometheus` declared** (synthesis D6 open).
- **No OpenTelemetry / Brave / Zipkin / `micrometer-tracing`** — only synthetic `traceId`/`spanId` Kafka headers with a TODO (synthesis D6 open).
- Structured logging via `logging.structured.format.console: logstash` — **only in `sss`**.

## 9. Open decisions (synthesis § 5)

| ID | Decision |
|---|---|
| D1 | Profile name `simpl-spring/` vs `simpl-jvm/` vs `simpl-backend/` |
| D2 | MQTT QoS: code (QoS1) vs property default (QoS2) |
| D3 | `:sss` Konsist arch tests: require? |
| D4 | `simpl-spring-mqtt` Spring Boot 3.5.7 vs 3.4.4 alignment |
| D5 | Redis Cluster incompatibility: warn/error/silent? |
| D6 | OTel adoption roadmap |
| D7 | DLQ intent in `simpl-spring-kafka` |
| D8 | SSS name (Support Ticket vs Support Sync vs Simpl Spring Stack) |
| D9 | `simpl-rest-delivery` explicit vs transitive in `rgz`/`rgado` |
| D10 | `explicitApi()` adoption in Tier 1 libs |
| D11 | Detekt policy consistency (`warningsAsErrors`, `maxIssues`) |
