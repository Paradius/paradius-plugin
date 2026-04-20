# Redis conventions (SIMPL)

> Source: `docs/kotlin-spring/99-synthesis.md` Apéndice A.3.5 + § 1.3 rule 03 (form 03, form 11, form 15 §Q3).

## Three coexisting uses

### 1. SDK `simpl-spring-redis` — domain entities

- Consumed by `sss`.
- Namespace: `simpl-redis.connectors.{primary,rms,rms-replica}.{host,port,username,password}` + `simpl-redis.repositories.*` per entity.
- Ports under `com.simplautomation.io.redis.ports.{primary,rms}.{readers,writers}`.
- Entity base: `SimplCrudRepository<E, K>` from `simpl-spring-redis-crud-repository`.

### 2. Raw `StringRedisTemplate` — dedup / idempotency

- Used by gateways `rgz` and `rgado`.
- Namespace: standard Spring `spring.data.redis.*`.
- Key scheme:
  - `rgz:dedup:comment:<commentId>` TTL 5m (`ZendeskEventMapper.kt#L90-L108`).
  - `ado:dedup:<subscriptionId>:<revision>` (`AdoEventMapper.kt#L92-L103`).

### 3. Raw `StringRedisTemplate` + Lua — HTTP outbox

- Used by `simpl-rest-delivery` (see `./delivery-outbox.md`).
- Keys: `<keyPrefix>:rest-delivery:<suffix>` — `_idx:due`, `_corr:<id>`, etc.
- **Incompatible with Redis Cluster** for multi-slot keys (`RedisDeliveryOutboxAdapter.kt#L54-L58`). **Synthesis D5 open**: gate threshold (warn/error/silent) undecided.

## Pub/sub

- `RedisEntityExpirationListener implements MessageListener`, registered via `RedisMessageListenerContainer` + `PatternTopic` inside `simpl-spring-redis-crud-repository`.
- Gate: `simpl-redis.expiry-listener.enabled=true`.

## Declarative cache

- **`@Cacheable` — 0 hits monorepo-wide** (form 03 Q5). Do not introduce without an ADR.

## TLS / Cluster

- 0 TLS evidence in `application.yml` sampled across `sss`/`rgz`/`rgado`.
- Cluster mode blocked for outbox Lua scripts.

## Rule-author references

- Rule: `paradius-cursor-plugin/assets/rules/spring/03-spring-data-and-redis.mdc`.
- Observation rule: `paradius-cursor-plugin/assets/rules/simpl-spring/03-simpl-spring-redis-and-idempotency.mdc`.
```
