# Release + versioning (SIMPL JVM)

> Source: `docs/kotlin-spring/99-synthesis.md` § 2 (release-manager role) + Apéndice C (form 01 §Q5, form 07 §Q4, form 11, form 09).

## Version source

- Plugin `com.github.jmongard.git-semver-plugin` **0.14.0** — present in every audited Tier 1 / Tier 2 module.
- Branch-based semver: the plugin inspects git tags and the current branch to derive `project.version`.

## Runtime version metadata (apps)

- `springBoot { buildInfo { ... } }` block in `sss/build.gradle.kts#L106-L115`.
- Exposes version / build-time / commit through the Actuator `info` endpoint.

## Local iteration — `USE_LOCAL_LIBS`

- Gradle property `-PUSE_LOCAL_LIBS=true` (or env equivalent) toggles `project(":simpl-spring-*")` substitutions in `settings.gradle.kts`.
- Off by default — downstream consumers fetch `com.simplautomation:simpl-*` artifacts via the normal Maven coordinates.

## Publication

- Gradle Maven publish blocks declare:
  - `groupId = "com.simplautomation"`
  - `artifactId = project.name`
  - Repositories: internal Artifactory / Maven repo (resolution via `settings.gradle.kts` `dependencyResolutionManagement.repositories`).
- Apps (`sss`, `rgz`, `rgado`) publish Spring Boot-built fat JARs; libs publish standard Maven artifacts with POM + sources (varies by module — audit per-module `publishing { … }` before assuming).

## No app-store flow

- There is **no** Google Play / App Store / TestFlight step in the JVM path. The role `kotlin-spring-release-manager` drives Maven publish + Git tag + build-info propagation, not mobile store uploads.

### Shell policy constraints

The `kotlin-spring-release-manager` role is tagged `release_scope: "customer"` in `src/config/roles/data.ts`. The shell hook policy grants it:

- `git tag`, `git commit`, `git push --follow-tags`, `git push origin <tag>`, `git fetch`, `git pull` — **allowed** in the customer repo.
- `./gradlew publish`, `./gradlew release`, or any non-git command — **allowed** (classified as `unknown` → `allow`; Gradle is the release engine).

Explicitly denied:

- `git push --force`, `git push -f` — catastrophic.
- `git reset --hard` — catastrophic.
- `git clean -fd` — catastrophic.
- `git branch -D main|master` — catastrophic.
- Any mutation inside `$PARADIUS_DEV_REPO` — that territory belongs to `plugin-updater`.

If a release attempt hits a deny it means either (a) the role config lost its `release_scope` (audit `data.ts`), or (b) the command falls under a catastrophic form (rewrite it without `--force` etc.). Both cases are deliberate, not oversights — the owner must update this document before adjusting policy.

Coordinator routing for which role to dispatch lives in `assets/rules/coordinator/01-delegate.mdc`.

## Version matrix (detectable anchors)

| Tool | Version | Anchor |
|---|---|---|
| Kotlin | 2.1.20 | `kotlin("jvm") version "2.1.20"` |
| JVM toolchain | 21 | `JavaLanguageVersion.of(21)` |
| Gradle wrapper | 8.13 | `gradle-wrapper.properties` |
| Spring Boot (apps) | 3.4.2 | `id("org.springframework.boot") version "3.4.2"` |
| Spring Boot (Tier 1 lib BOM) | 3.4.4 | platform import |
| Spring Boot (mqtt — drift) | 3.5.7 | platform import (synthesis D4 open) |
| ktfmt | 0.22.0 (`kotlinLangStyle()`) | `ktfmt` plugin block |
| Detekt | 1.23.8 | `detekt` plugin block |
| `git-semver-plugin` | 0.14.0 | plugin id `com.github.jmongard.git-semver-plugin` |
| `tech.mappie.plugin` | 2.1.20-1.2.0 | apps only |
| `org.gradle.test-retry` | 1.6.2 | kafka + redis only |

Any drift from this matrix is a review signal; the rule profile `spring/00-spring-boot-baseline.mdc` and `kotlin/00-kotlin-best-practices.mdc` use these as anchors.

## Rule-author reference

- Role: `kotlin-spring-release-manager`.
- Knowledge-doc consumers: `kotlin-spring-app-builder` (for `USE_LOCAL_LIBS` semantics), `kotlin-spring-release-manager`.
