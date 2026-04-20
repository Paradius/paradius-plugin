# Testing conventions (Kotlin+Spring — SIMPL)

> Source: `docs/kotlin-spring/99-synthesis.md` § 1.1 rule 05 + Apéndice B.3 + Apéndice C (form 12, form 18 §C).

## Frameworks (what SIMPL uses)

| Concern | Framework | Version |
|---|---|---|
| Runner | JUnit 5 | via Boot BOM |
| Assertions | AssertJ | 3.27.3 |
| Mocking | Mockito + `mockito-kotlin` | Core 5.17.0, Kotlin 5.4.0 |
| Architecture | Konsist | 0.17.3 |
| Containers | Testcontainers | 1.20.4 (`sss`) / 1.21.4 (`rgz`, `simpl-spring-kafka`) |
| Kafka test | `spring-kafka-test` | BOM-managed |
| Awaitility | Awaitility | 4.3.0 (`simpl-spring-kafka`) |

## Not adopted (do not introduce)

- **Kotest — 0 monorepo hits** (form 12 Q2).
- **MockK — 0 in SSS subgraph** (`rgz`/`rgado`/`sss`/`urs`/`pop`/`rvs`: 0 `io.mockk`). Historical hits in `avs`/`cvs`/`lvs` only. Do not propose for new code in the SSS subgraph.
- **`kotlin-test-junit5`** exists as a bridge only — not the default assertion syntax.

## Slices used

- **`@SpringBootTest`** predominant in apps and libs.
- **`@WebMvcTest`** only in gateway webhook controllers (`rgz`, `rgado`).
- **0** `@DataJpaTest`, `@DataRedisTest`, `@JsonTest` in SSS subgraph main tests.

## Fixtures

- `simpl-spring-testing` publishes a consolidated BOM + Testcontainers + Mockito + Konsist + fixtures via `java-test-fixtures` + `api`.
- Consumers: all apps + most Tier 1 libs.

## Architecture tests

- Every `simpl-spring-*` lib ships a `LibraryArchitectureTest` (Konsist) — see `hexagonal-pattern.md`.
- Apps ship `ArchitectureTest` (`rgz`, `rgado`). `:sss` does **not** (synthesis D3 open).

## Rule-author reference

- `paradius-cursor-plugin/assets/rules/kotlin/05-kotlin-testing-idioms.mdc`.
- Role: `kotlin-spring-test-writer` in `paradius-cursor-plugin/src/config/roles/data.ts`.
```
