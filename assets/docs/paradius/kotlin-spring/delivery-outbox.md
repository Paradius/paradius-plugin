# simpl-rest-delivery outbox

> Source: `docs/kotlin-spring/99-synthesis.md` Apéndice A.3.2 + § 1.3 rule 04 (form 11, form 15 §Q4, §Q6).

## Contract

- **At-least-once HTTP delivery** — external APIs consuming deliveries MUST be idempotent.
- `staleTimeoutMs` reclaim reintroduces duplicates when a worker claims but crashes before outcome is written.

## Ports (public API)

- `DeliveryClientPort.enqueue(method, url, headers, body, correlationId, operationType, groupId)` — sole entry point. App code never constructs `RestTemplate` or hits the URL directly.
- `DeliveryOutboxPort.save / claim / complete / fail` — Redis ZSET adapter.
- `DeliveryExecutor.execute(request)` — `SimplHttpDeliveryExecutor` by default.
- `DeliveryListener.onDelivered / onPermanentFailure / onExhausted` — outcome fanout. `simpl-rest-gateway` provides `GatewayDeliveryOutcomeHandler` as an extensible base filtered by `groupId`.

## Scheduling requirement

- **The app MUST `@EnableScheduling`.** The library does not register scheduling itself (`SimplDeliveryAutoConfiguration.kt#L39-L117`).
- `SimplDeliveryWorker.processDue` is the `@Scheduled` entry point.

## Circuit breaker

- **In-process** by `groupId`. `ConcurrentHashMap<String, GroupCircuitState>` inside `SimplDeliveryWorker` — **not distributed**. Scale out ⇒ per-instance circuit state.

## HTTP executor defaults

| Setting | Default | Property |
|---|---|---|
| Connect timeout | 10,000 ms | `simpl.delivery.http.connect-timeout-ms` |
| Read timeout | 30,000 ms | `simpl.delivery.http.read-timeout-ms` |

## HTTP outcome classification

| HTTP status / exception | Outcome | `DeliveryResult` |
|---|---|---|
| 2xx | success | `DeliveryResult.Success` |
| 4xx (not 429) | permanent | `DeliveryResult.PermanentFailure` |
| 429, 5xx | retry | `DeliveryResult.Retry` |
| `ResourceAccessException` | retry | `DeliveryResult.Retry` |

## Retry

- `BackoffCalculator` — exponential cap + full jitter (`BackoffCalculator.kt#L27-L35`).
- Config: `simpl.delivery.retry.{base-delay-ms, max-delay-ms, max-attempts, batch-size}` via `SimplDeliveryProperties.Retry`.

## Cluster constraint

- Outbox keys are multi-slot. **Redis Cluster not supported** (synthesis D5 open).

## Rule-author reference

- `paradius-cursor-plugin/assets/rules/simpl-spring/04-simpl-spring-delivery-outbox.mdc`.
```
