Main router for Kotlin + Spring Boot test tasks inside the SIMPL monorepo.

## Routing

1. Detect test type:
   - **Unit test** (pure Kotlin, no Spring context) → use JUnit 5 + MockK. Fast lane.
   - **Slice test** (`@WebMvcTest`, `@DataJpaTest`, `@JsonTest`, `@WebFluxTest`) → targeted Spring slice, no full context. Fast-ish lane.
   - **Integration test** (`@SpringBootTest`) → full context, prefer Testcontainers for DB/Kafka/Redis. Slow lane.
   - **Contract test** (Spring Cloud Contract or Pact) → only when the service has declared contract obligations with downstream consumers.
2. Apply the loaded `kotlin/` and `spring/` test conventions from the rule profiles.
3. When the workspace is a SIMPL service, also apply `simpl-spring/` test conventions.
4. Keep context minimal: do not restate rules already defined in the canonical rule file.

## Notes

- **Behaviour-first assertions.** Test the contract the class promises, not its internal structure. If changing the implementation without changing the contract would break the test, the test is wrong.
- **No optimistic tests.** A test that only asserts `result != null` is worthless. Assert the exact expected value / state / side-effect.
- **Test pyramid.** Unit > Slice > Integration in count. Integration tests cover critical end-to-end journeys only.
- **Testcontainers** is the default for DB/Kafka/Redis integration. Do not use in-memory H2 for PostgreSQL-targeted code.
- **MockK discipline.** Prefer relaxed mocks only where justified; otherwise explicit `every { ... } returns ...`.
- **Run impacted tests** before finishing: `./gradlew :<module>:test --tests '*FooTest'`.

## Semantic quality defaults

- Do not present pseudo-code as "implemented tests" unless the files/patches were actually created and compiled.
- If repository context is missing (no existing test directory layout inspected), provide a minimal test scaffold and explicitly mark assumptions.
- Always include remaining coverage gaps, not only the happy path.

## Output expectations

1. Test type selected (unit / slice / integration / contract) and reason.
2. Files changed and template used.
3. Validation commands run and pass/fail result (`./gradlew :<module>:test ...`).
4. Remaining coverage gaps.
5. Next test step for the user.
