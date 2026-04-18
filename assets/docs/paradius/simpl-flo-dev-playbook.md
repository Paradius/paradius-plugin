# SIMPL flo_dev playbook

Extended validation playbook for `flo_dev`. Rule `09-simpl-testing` points here when the quick checklist isn't enough.

**Philosophy**: if you can't test it in `flo_dev`, you can't ship it.

---

## What flo_dev is for

1. **Validate alignment** — visual check against spec before wiring up the real backend.
2. **Simulate real conditions** — mock server behaves like prod (same topics, same shapes).
3. **Accelerate development** — no waiting for real backend.
4. **Document behavior** — flows are executable docs.

---

## Directory layout

```
flo/flo_dev/lib/
├── {context}_flows/              ← reactive flows by bounded context
│   ├── flows/{action}_flow.dart  ← simulates server response
│   └── rules/{action}_rules.dart ← reactive rule for the flow
├── playgrounds/                  ← isolated component testing
│   ├── playgrounds_index_page.dart
│   └── {feature}_playground.dart
├── replicator/
│   ├── initial_entities_setup.dart
│   ├── reactive_rules_setup.dart
│   └── standard_environment_replicator.dart
└── playgrounds_main.dart
```

---

## Flow pattern

```dart
// flo/flo_dev/lib/{context}_flows/flows/{action}_flow.dart
class SafetyZoneUpdateFlow implements SimplFlow {
  SafetyZoneUpdateFlow({required this.labels, required this.targetStatus});

  final List<String> labels;
  final SafetyZoneStatus targetStatus;

  @override
  String get name => 'safety_zone_update';

  @override
  void execute({
    required SimplMockMqttBloc mqtt,
    required SimplEntityStorage storage,
    SimplFlowLogger? logger,
  }) {
    // 1. update entities in storage
    for (final label in labels) {
      final zone = storage.safetyZones[label];
      if (zone == null) continue;
      storage.safetyZones[label] = zone.copyWith(status: targetStatus);
    }

    // 2. emit server response
    mqtt.emitMessage(
      SimplMqttTopics.safetyZonesUpdate,
      SafetyZonesUpdateResponse(labels: labels, status: targetStatus).toJson(),
    );
  }
}
```

---

## Registering a rule

```dart
// flo/flo_dev/lib/replicator/reactive_rules_setup.dart
_addMessageParserRule(
  mqtt,
  storage,
  SimplMqttTopics.safetyZonesUpdate,
  SafetyZonesUpdate.fromJson,
  (msg) => SafetyZoneUpdateFlow(
    labels: msg.labels,
    targetStatus: msg.targetStatus,
  ),
  logger: logger,
);
```

---

## Playgrounds

### Dedicated (isolated)

```dart
class SafetyZonePlayground extends StatelessWidget {
  const SafetyZonePlayground({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Safety Zone Playground')),
    body: /* component under test */,
  );
}
```

Register in `playgrounds_index_page.dart`:

```dart
const _PlaygroundButton(
  title: 'Safety Zone Playground',
  description: 'Test safety zone selection and lock/unlock',
  route: '/playgrounds/safety-zones',
),
```

### Integrated

The owning page IS the playground (e.g., `LayoutsPage` for safety zones). Document which page serves as playground in the feature's README or a file-top comment.

---

## Initial entities

```dart
// flo/flo_dev/lib/replicator/initial_entities_setup.dart
Map<String, SafetyZone> createInitialSafetyZones(SimplLayout layout) {
  final zones = <String, SafetyZone>{};
  for (var i = 1; i <= 5; i++) {
    zones['SZ-$i'] = SafetyZone(
      label: 'SZ-$i',
      polygon: _calculatePolygon(layout, i),
      status: i.isEven ? SafetyZoneStatus.ENABLED : SafetyZoneStatus.DISABLED,
    );
  }
  return zones;
}
```

---

## Post-work checklist

### For features with backend commands

```
□ Create Flow in flo_dev/{context}_flows/flows/
  └── implements SimplFlow
  └── mocks server response (update entity, emit response)

□ Create Rules in flo_dev/{context}_flows/rules/
  └── defines reactive behavior

□ Register in reactive_rules_setup.dart
  └── _addMessageParserRule() maps MQTT topic → Flow

□ Add initial entities if needed
  └── update initial_entities_setup.dart
```

### For new UI components

```
□ Decide playground type:
  ├── Isolated component?          → dedicated playground
  └── Integrated in existing page? → use that page as playground

□ Create playground (if dedicated):
  └── flo_dev/lib/playgrounds/{feature}_playground.dart
  └── register in playgrounds_index_page.dart

□ Validate visually:
  └── run flo_dev → navigate to playground → verify
```

---

## Validation before "done"

```
□ Feature code compiles, lint clean
□ flo_dev compiles with new flows/playgrounds
□ Run flo_dev and validate:
  □ Navigate to relevant playground/page
  □ Component renders correctly
  □ Actions trigger expected responses
  □ State updates reflect in UI
  □ Edge cases handled (loading, error, empty)
```

---

## Common mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Missing flow registration | Flow exists but doesn't respond to messages | Add `_addMessageParserRule` in `reactive_rules_setup.dart` |
| No playground for new component | Can't validate visually | Create dedicated playground OR document which page serves |
| Incomplete initial data | Flow expects entities that don't exist | Add them to `initial_entities_setup.dart` |

---

## What to create when

| If adding... | Create in flo_dev |
|---|---|
| Backend command | Flow + Rules + register |
| New page | Playground (optional — page itself works) |
| New widget | Playground (if can't use an existing page) |
| New entity type | Initial entities + Flow |
| New bounded context | `{context}_flows/` directory |
