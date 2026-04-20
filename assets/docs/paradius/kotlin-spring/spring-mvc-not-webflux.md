# Spring MVC (servlet stack) — NOT WebFlux

> Source: `docs/kotlin-spring/99-synthesis.md` § 1.2 rule 05 (form 02 §Q5, form 18 §Q16).

## Stack reality

- `rgz`, `rgado`, `sss`: use `spring-boot-starter-web` (Tomcat-backed servlet).
- `simpl-rest-gateway`: uses raw `spring-web` (no starter).
- **0 occurrences** of `spring-boot-starter-webflux`, `WebClient`, `Mono<`, `Flux<` in `rgz` / `rgado` / `sss` main code.
- **0 `suspend fun`** in the same subgraph (form 18 §Q16).

## Kotlin coroutines presence

- `its` (not in SSS subgraph) consumes `kotlinx-coroutines-reactor`. Scope coroutines to a single module if introduced.

## Decision framework

Before introducing WebClient or Reactor:

1. Is the call in the SSS subgraph (`rgz`/`rgado`/`sss` + `simpl-rest-*`)? → Do not introduce. Use `RestTemplate` + `DeliveryClientPort`.
2. Is it a new side-subgraph (e.g. `its`)? → Scope to that module, document in `build.gradle.kts` comment.
3. Always: an ADR or a synthesis update is required; the rule profile enforces this.

## Common substitutions

| Would-use | Actually use | Why |
|---|---|---|
| `WebClient` outbound HTTP | `DeliveryClientPort.enqueue` | At-least-once outbox, retries, circuit breaker — see `./delivery-outbox.md` |
| `WebFlux` reactive controller | `@RestController` + `@RequestMapping` | Matches rgz/rgado pattern |
| Kotlin `suspend fun` in service | Plain function + blocking RestTemplate | Matches SSS subgraph discipline |

## Rule-author reference

- `paradius-cursor-plugin/assets/rules/spring/05-spring-mvc-not-webflux.mdc`.
```
