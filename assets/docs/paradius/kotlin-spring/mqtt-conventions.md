# MQTT conventions (SIMPL)

> Source: `docs/kotlin-spring/99-synthesis.md` Apéndice A.3.4 (form 05). **MQTT is NOT part of the SSS subgraph** (`rgz`/`rgado`/`sss`: 0 MQTT dependencies). Adopted by `pop`, `urs`, `rvs`, `avs`.

## Stack

- Spring Integration MQTT + Eclipse Paho MQTT **v5** (`org.eclipse.paho:org.eclipse.paho.mqttv5.client:1.2.5`).
- BOM: `spring-boot-dependencies:3.5.7` in `simpl-spring-mqtt` — **drifts** from Kafka/Redis (3.4.4) and apps (3.4.2). **Synthesis D4 open**: alignment is an architectural call.

## Gate

- Auto-config activates when `simpl-mqtt.server-uris` is set (`SimplSpringMqttAutoConfiguration.kt#L20-L37`). Without that property, the library is dormant.

## Topics

- Constants in `simpl-spring-mqtt/.../MqttTopics.kt`.
- Wildcard `+` is substituted by `workstationLabel` in WS flows (`MqttFlows.kt#L355-L361, L787-L807`).

## QoS

- **Effective QoS is 1** (`MqttQOS.QOS_1_AT_LEAST_ONCE`) in `MqttGateway.publish` + producer/consumer flow factories.
- Exception: `RobotConfigurationJsonPublisherAdapter` uses `QOS_2_EXACTLY_ONCE`.
- Property `simpl-mqtt.default-qos` defaults to `2` in `SimplMqttConfig.kt#L87-L92` but **is not read in production**. **Synthesis D2 open**: cement QoS1 (actual) or QoS2 (declared)?

## Reconnect

- `MqttConnectionOptions.isAutomaticReconnect = true`; `maxReconnectDelay` from config (`MqttCoreConfig.kt#L34-L52`).

## Credentials

- Env-substituted in YAML: `MQTT_USERNAME`, `MQTT_PASSWORD`. **No Spring Cloud Config, no Vault**.

## Rule-author reference

- Observation rule: `paradius-cursor-plugin/assets/rules/simpl-spring/02-simpl-spring-messaging-conventions.mdc`.
```
