# Kafka conventions (SIMPL)

> Source: `docs/kotlin-spring/99-synthesis.md` § 1.2 rule 06 + Apéndice A.3.3 (form 04, form 13 §Q3-Q4, form 15 §Q2).

## Topic discipline

- **All topic names are constants in `simpl-spring-kafka/.../PrivateTopics.kt`** (`internal` visibility). Families currently exposed:
  - `puls.support.zendesk.*` (events from Zendesk webhooks)
  - `puls.support.ado.*` (events from ADO webhooks)
  - `puls.support.ticket.*` (cross-source unified ticket events)
- **Services never inline topic strings.** Publishers consume `*PublisherPort` / `@DocumentedPort` interfaces.

## Group IDs

- Group-id equals the service name as declared in `application.yml`:
  - `rgz` → `group-id: rgz`
  - `rgado` → `group-id: rgado`
  - `sss` → `group-id: sss`

## Serialization

- **JSON via Jackson, no Avro/Protobuf** (form 04 Q4 — 0 monorepo hits).
- Producer: key `StringSerializer`, value `JsonSerializer(isAddTypeInfo=false)` (`SimplKafkaTemplate.kt#L59-L75`).
- Consumer: `ByteArrayDeserializer` + `BytesJsonMessageConverter` (`BrokerConfigHelpers.kt#L32-L48`).

## Listener placement

- `@KafkaListener` **only** inside `simpl-spring-kafka.internal.*` (e.g. `SupportTicketCreateConsumerAdapter.kt#L13-L27`).
- Apps inject the matching `*ConsumerPort` and implement handlers as plain methods.

## Error handling

- `ConcurrentKafkaListenerContainerFactory.setCommonErrorHandler(SimplSpringKafkaExceptionHandler)`.
- `DefaultErrorHandler` + `FixedBackOff(5000ms, 3)` — **values hard-coded in `SimplSpringKafkaExceptionHandler.kt#L16-L26`**, not exposed as properties.
- Non-retryable: `ListenerExecutionFailedException`, `MessageConversionException`.
- **No DLQ** (`DeadLetterPublishingRecoverer` — 0 hits monorepo-wide). Errors notified via `ExceptionHandlerPort` / `PrivateBrokerExceptionHandlerPort` to the app (**synthesis D7 open**: "is 'no DLQ' intentional?").

## Tracing headers

- Synthetic `traceId` / `spanId` headers added by `KafkaProducerInterceptor.kt#L24-L34` with an OTel TODO (**synthesis D6 open** — no real OpenTelemetry / Micrometer Tracing adoption today).

## Rule-author reference

- Rule: `paradius-cursor-plugin/assets/rules/spring/06-spring-integration-messaging.mdc`.
- Observation rule: `paradius-cursor-plugin/assets/rules/simpl-spring/02-simpl-spring-messaging-conventions.mdc`.
```
