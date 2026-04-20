# Hexagonal pattern (SIMPL `simpl-spring-*` libs)

> Source: `docs/kotlin-spring/99-synthesis.md` Apéndice A.4 + § 1.3 rule 01 (form 17).

## Ports vs internal — package layout

Every `simpl-spring-*` library follows this canonical skeleton:

```
com.simplautomation.<lib>/
├── ports/                — public interfaces (`*Port`)
├── internal/             — adapters `@Component`/`@Service` with Kotlin `internal` modifier
├── models/               — `data class` / `sealed`
└── Simpl<Lib>AutoConfiguration.kt  — `@AutoConfiguration` or `@Configuration`
```

## Boot 3 auto-config registration

- `src/main/resources/META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports` lists `Simpl*AutoConfiguration` / `Simpl*Configuration` entries.
- Examples: Kafka, Redis, MQTT, Delivery each ship exactly one entry in this file.

## Entry class

- `@AutoConfiguration` (Kafka/MQTT/Delivery) or `@Configuration` (Redis).
- `@ComponentScan` selective on `internal/`.
- `@ConditionalOn*` gates by property or classpath.

## Properties

- Namespace `simpl-<lib>` or `simpl.<lib>`.
- Prefer `@ConfigurationProperties` with `data class` + `val` (Boot 3 auto-binding, **no `@ConstructorBinding`**).
- Tolerated exception: `class` with `@Value` — e.g. `SimplKafkaConfig`. Treat as legacy, not aspirational.

## `@DocumentedPort` convention

- Ports carry `@DocumentedPort` + KDoc (validated by Konsist in `simpl-rest-gateway`).
- Read/write split by dataset in `simpl-spring-redis` (`*ReaderPort` / `*WriterPort`).

## Konsist architecture tests

- Each lib ships `LibraryArchitectureTest` (ref: `simpl-rest-delivery/src/test/.../LibraryArchitectureTest.kt#L36-L102`).
- Common assertions:
  - No wildcard imports.
  - Ports = interfaces in `ports/`.
  - `internal/` package contains only Kotlin `internal` tokens.
  - Library does not declare `@EnableScheduling` (only the app does).
  - No imports of foreign libs (e.g. delivery does not import `com.simplautomation.rest.{ado,zendesk}`).
- Apps ship `ArchitectureTest` with overlay rules (`rgz`/`rgado`):
  - `@RestController` only in `.inbound.*`.
  - Configs are `@Configuration`/`@ConfigurationProperties` only.
  - No `KafkaListenerContainerFactory` in main code.
- **`:sss` has no Konsist arch tests today — synthesis D3 open**.

## Konsist vs ArchUnit

- **Konsist**: 52 files / 341 matches across the monorepo.
- **ArchUnit**: 0 hits. Do not introduce it.

## Rule-author references

- `paradius-cursor-plugin/assets/rules/spring/02-spring-boot-autoconfig-skeleton.mdc`
- `paradius-cursor-plugin/assets/rules/simpl-spring/01-simpl-spring-ports-and-adapters.mdc`
- `paradius-cursor-plugin/assets/rules/simpl-spring/05-simpl-spring-architecture-tests.mdc`
```
