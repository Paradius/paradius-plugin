# Testing anti-patterns

Catalog of test-quality failures that the `test-driven-development` skill rejects.
Each entry explains the pattern, why it is harmful, the diagnostic sign, and the fix.

This file is binding for the Paradius stack:

- **Dart / Flutter** (`flutter-test-writer` role): widget / bloc-cubit / Patrol tests.
- **Node / TypeScript plugin** (`plugin-architect`, plugin internals): `node:test` + assertions.
- **Kotlin / Spring** (`kotlin-spring-test-writer` role): JUnit 5 + MockK + Testcontainers.

The `review-gates` code-quality gate references these sections by heading.

---

## 1. Tautological assertion

**Pattern.** The assertion expresses no constraint an implementation could violate.

```ts
expect(result).toBeDefined();
expect(typeof result).toBe("object");
expect(result).not.toBeNull();
```

```kotlin
assertThat(service.compute()).isNotNull()
```

**Why harmful.** Any non-crash implementation passes. The test guards nothing.

**Diagnostic.** If you replaced the implementation with `return Object()` / `return {}`, the test still passes.

**Fix.** Assert the exact expected value, state change, or side effect.

```ts
expect(result).toEqual({ status: "approved", score: 0.87 });
```

---

## 2. Implementation-coupled test

**Pattern.** The test asserts on an internal method call, internal state, or internal sequence that is not part of the public contract.

```ts
expect(service.internalCache.get).toHaveBeenCalledWith("user:1");
```

```kotlin
verify(exactly = 1) { repo.findByIdInternal("u-1") }
```

**Why harmful.** Refactoring — the explicit non-goal of a refactor is to preserve behavior — breaks the test. The test prevents refactoring, not regressions.

**Diagnostic.** Renaming a private method breaks the test without any behavior change.

**Fix.** Assert on the public output (return value, emitted event, persisted row). If the only observable effect is an internal call to a collaborator, make the collaborator a real dependency (fake / in-memory) rather than a mock, and assert on the collaborator's observable state.

---

## 3. Test-then-implement collapse (passed-on-first-run)

**Pattern.** The test is authored alongside the implementation and passes on its first run.

**Why harmful.** The RED step was never observed. If the assertion is wrong, the implementation covers it up. The test is unverified.

**Diagnostic.** Check the commit/run log. If there is no run where the test failed before the implementation was written, the test is suspect.

**Fix.** Two options:

1. Comment out the implementation (or revert to `throw Error("unimplemented")`), re-run. Observe the expected failure. Restore.
2. If the implementation is already merged, mutate the implementation: flip a boolean, return `null`, change an operator. Re-run. Confirm the test fails for the mutation. Restore.

---

## 4. Happy-path-only coverage

**Pattern.** The test file covers only the "everything works" case. Error paths, empty inputs, boundary values, invalid states are missing.

**Why harmful.** Production bugs live in edge cases. A suite that only covers the happy path gives false confidence.

**Diagnostic.** Count `describe` / `it` blocks. Ratio of happy-path tests to edge-case tests exceeds 3:1 without justification.

**Fix.** For every public function, add tests for at least:

- Empty input (zero items, empty string, null where allowed).
- Invalid input (validation boundary).
- Error propagation (downstream failure surfaces correctly).
- Boundary values (off-by-one, min/max).

---

## 5. Sleep-based wait

**Pattern.** The test uses `sleep`, `delay`, `Thread.sleep`, `await Future.delayed` to wait for an async operation.

```dart
await tester.pump();
await Future.delayed(const Duration(milliseconds: 500));
expect(find.text("Done"), findsOneWidget);
```

```kotlin
Thread.sleep(1000)
assertThat(state.value).isEqualTo(State.READY)
```

**Why harmful.** Flaky on slow CI. Hides race conditions. Timing-coupled.

**Diagnostic.** Grep for `sleep`, `delay`, `pump(Duration(`, `Thread.sleep` in test files.

**Fix.**

- **Flutter:** `await tester.pumpAndSettle()` for animations; `whenListen` + `mockStream` for bloc flows.
- **Kotlin:** `awaitility` library polling on the observable condition; for coroutines use `runTest` with virtual time.
- **Node:** `await until(() => condition)` with a timeout wrapping the observable condition.

---

## 6. Mock of the System Under Test

**Pattern.** The test mocks the very class it claims to test.

```kotlin
val service = mockk<UserService>()
every { service.register(any()) } returns User("u-1")
assertThat(service.register(input).id).isEqualTo("u-1")
```

**Why harmful.** You are asserting on the mock's return value, not on real behavior. Any change to the real implementation passes.

**Diagnostic.** The SUT class name appears on both sides of `mockk<X>()` / `jest.mock()` in the same test.

**Fix.** Instantiate the real class. Mock only its external collaborators (network, DB, clock).

---

## 7. Shared mutable state between tests

**Pattern.** Tests share a module-level variable, a singleton, or a file-system state that is not reset between tests.

**Why harmful.** Test outcome depends on execution order. Non-determinism. A failure in test N may leave test N+1 in an unexpected state.

**Diagnostic.** Tests pass when run alone but fail when run as a suite (or vice versa). Run the suite in random order; compare outcomes.

**Fix.**

- Fresh fixtures in `beforeEach` / `setUp`.
- Tear-down in `afterEach` / `tearDown`.
- For DB tests, wrap each test in a transaction that rolls back.
- For filesystem tests, use `mkdtemp` + `rm` in before/after hooks.

---

## 8. Missing negative assertion on error paths

**Pattern.** The test expects an exception but only asserts that "an error was thrown", not which error or with which message.

```ts
expect(() => parse(input)).toThrow();
```

```kotlin
assertThrows<Exception> { repo.save(invalid) }
```

**Why harmful.** A `NullPointerException` or `TypeError` counts as a pass. Real validation errors are not distinguished from crashes.

**Fix.** Assert the exact error type AND a stable part of the message.

```ts
expect(() => parse(input)).toThrow(new ValidationError("age must be >= 0"));
```

```kotlin
val ex = assertThrows<ValidationException> { repo.save(invalid) }
assertThat(ex).hasMessageContaining("age must be")
```

---

## 9. Golden-file drift

**Pattern.** Tests compare generated output to a golden file that is regenerated on failure without review.

**Why harmful.** Regenerating the golden file on every failure makes the test a no-op. Any bug that changes output is "fixed" by overwriting the golden file.

**Diagnostic.** The test has a `--update` / `updateGoldens: true` flag that is set by default in local runs.

**Fix.** Golden-file regeneration requires an explicit flag (`UPDATE_GOLDENS=1`). CI must fail if golden files drift. A regeneration is reviewed as a diff in the PR.

---

## 10. Time-coupled test

**Pattern.** The test depends on the real clock.

```ts
const token = generateToken();
expect(token.expiresAt).toBe(Date.now() + 3600_000);
```

**Why harmful.** Flaky near midnight, during DST transitions, on slow CI. The assertion on real `Date.now()` is almost always slightly off.

**Fix.** Inject a clock. Assert on duration, not absolute time.

```ts
const clock = new FixedClock(1_700_000_000_000);
const token = generateToken({ clock });
expect(token.expiresAt).toBe(1_700_003_600_000);
```

---

## 11. Single mega-test

**Pattern.** One test asserts 10 things. When it fails, you get one failure message for a chain of issues.

**Why harmful.** First failing assertion short-circuits the rest. The root cause is obscured. Diff-debugging multiplies.

**Diagnostic.** A single `it` / `test` block with more than 3 assertions or more than 30 lines of body.

**Fix.** Split by behavior. One `it` per behavior. Use `describe` to group.

---

## 12. Missing "why" in failure message

**Pattern.** The assertion has no custom message; when it fails, the output is `Expected X, got Y` with no domain context.

**Why harmful.** During debugging (especially remote CI logs), you cannot tell which of 50 similar assertions failed without cross-referencing the test name.

**Fix.** Add a custom message that describes the behavior under test.

```ts
assert.equal(token.userId, "u-1", "token must carry the caller's user id");
```

```kotlin
assertThat(token.userId).`as`("token must carry the caller's user id").isEqualTo("u-1")
```

---

## 13. Flutter-specific: restating framework invariants

**Pattern.** The widget test asserts that `Text` widgets exist when the code just hard-codes `Text(...)`.

**Why harmful.** Tests the framework, not the feature. Re-runs every time the framework changes.

**Fix.** Test behavior: user action → observable state change (nav, text content, bloc state). Use `find.byKey` with stable keys, assert on `ValueKey('submit-button')`, not on widget type.

---

## 14. Kotlin-specific: over-use of `relaxed = true`

**Pattern.** Every MockK mock is `relaxed = true` with no explicit `every { ... } returns`.

**Why harmful.** A relaxed mock silently returns defaults (`null`, `0`, `""`). The SUT behaviour differs from production, and no one notices.

**Fix.** `relaxed = true` is reserved for mocks whose calls you do not care about at all (e.g. logger). For every other mock, explicit stubs per method the SUT calls.

---

## 15. Spring-specific: `@SpringBootTest` misuse

**Pattern.** A unit-level concern (pure Kotlin logic, no Spring beans) is tested with `@SpringBootTest(webEnvironment = RANDOM_PORT)`, loading the full application context.

**Why harmful.** The test takes 2+ seconds instead of 5 ms. The suite becomes slow, so tests get skipped. Incentive toward coverage erosion.

**Fix.** Use the smallest Spring slice that exercises the behavior:

- Plain JUnit (no Spring) — pure logic.
- `@JsonTest` — Jackson serialization.
- `@WebMvcTest` / `@WebFluxTest` — controller + MockMvc/WebTestClient.
- `@DataJpaTest` — repository + embedded or Testcontainers DB.
- `@SpringBootTest` — only for end-to-end integration scenarios.

---

## Triggering these anti-patterns as review findings

When `review-gates` runs the code-quality gate, a finding of the form

> "Test at `path/to/test.kt:42` matches anti-pattern #N (<name>). See `skills/test-driven-development/testing-anti-patterns.md#N`."

is a blocking finding. It must be resolved before the implementer's work is accepted.
