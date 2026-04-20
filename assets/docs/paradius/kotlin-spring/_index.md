# Kotlin + Spring + SIMPL knowledge pool

> Dense, LLM-optimized mini-guides synthesized from `docs/kotlin-spring/99-synthesis.md` (2026-04-18). Every file cites at least one source form. Content is read by the `kotlin-spring-*` roles (`paradius-cursor-plugin/src/config/roles/data.ts`).

| File | Scope | Source forms |
|---|---|---|
| [./OVERVIEW.md](./OVERVIEW.md) | Topology + Tier 1/Tier 2 + flows-by-transport digest | 06, 07, 08, 09, 10, 11 |
| [./kafka-conventions.md](./kafka-conventions.md) | Topics, serialization, error handling, no DLQ | 04, 13 |
| [./mqtt-conventions.md](./mqtt-conventions.md) | Spring Integration + Paho v5 + QoS reality | 05 |
| [./redis-conventions.md](./redis-conventions.md) | SDK vs raw vs outbox Lua; cluster constraints | 03, 11 |
| [./delivery-outbox.md](./delivery-outbox.md) | `simpl-rest-delivery` at-least-once contract | 11 |
| [./hexagonal-pattern.md](./hexagonal-pattern.md) | Ports vs internal, Konsist, auto-config skeleton | 17 |
| [./testing-conventions.md](./testing-conventions.md) | JUnit 5 + Mockito + AssertJ + Konsist; no Kotest | 12, 18 |
| [./release-and-versioning.md](./release-and-versioning.md) | `git-semver-plugin`, `USE_LOCAL_LIBS`, Maven publish | 01, 09, 11 |
| [./spring-mvc-not-webflux.md](./spring-mvc-not-webflux.md) | Servlet MVC stack; no WebClient/Reactor in SSS | 02, 18 |
| [./webhook-security.md](./webhook-security.md) | HMAC (Zendesk) vs Basic Auth + IP allowlist (ADO) | 08, 13 |

---

## Usage by roles

- `kotlin-spring-app-builder`: whole pool.
- `code-reviewer` (Kotlin/Spring workspace): whole pool via resolver (parity with builder — reviewer cites what builder is graded against).
- `kotlin-spring-test-writer`: `testing-conventions.md` + `OVERVIEW.md`.
- `kotlin-spring-release-manager`: `release-and-versioning.md` + `OVERVIEW.md`.

## Maintenance

- Source of truth is `docs/kotlin-spring/99-synthesis.md`. If synthesis Appendix D changes, re-derive the affected file. Do not edit here without updating the synthesis citation.
- Open decisions (D1–D11 in synthesis § 5) are reproduced **in the bodies** of the affected files so the LLM reader surfaces them in review.
```
