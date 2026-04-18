# SIMPL decision trees — extended

Extended file-placement and bounded-context decision trees. Rule `01-simpl-architecture` points here for full form.

---

## File placement decision tree

```
Is it a complete flow/use case?
├── YES → Create feature: {context}/{feature_name}/
│         ├── Has logic?                  → application/
│         ├── Has UI?                     → presentation/
│         └── Has private widgets?        → presentation/src/ or underscore-prefixed siblings
│
├── NO → Used by multiple features in the same context?
│        ├── YES → {context}/shared/
│        │         ├── Cubit/logic?       → shared/application/
│        │         ├── Model?             → shared/domain/
│        │         └── Widget?            → shared/presentation/
│        │
│        └── NO → Used by multiple bounded contexts?
│                 ├── YES → flo/lib/shared/ (app-level)
│                 └── NO  → Probably goes in the feature itself
```

---

## Bounded context capacity

### Create a NEW bounded context when:

| Criterion | Example |
|---|---|
| Different domain entity | `robots/` vs `containers/` vs `areas/` |
| Different data source (MQTT topic) | Each entity has its own subscription |
| Independent lifecycle | Can exist/operate without the others |
| Different team ownership | Team autonomy across contexts |

### Keep in EXISTING context when:

| Criterion | Example |
|---|---|
| Same domain entity | `_robot_move/` stays in `robots/` |
| Operates ON the entity | `_robot_gear/` changes robot state |
| Shares the entity's cubit | Uses `RobotViewCubit` |
| Entity-specific UI | `RobotDetailPage` belongs to `robots/` |

**Rule**: if you're creating a flow that operates on entity X, it goes in context X.

### Bounded context skeleton

```
{context}/
├── shared/              ← 1 ViewCubit, 1 DataCubit, 1 View model
├── _{flow}/             ← N flows (actions on the entity)
├── {page}/              ← N pages (screens showing the entity)
└── {context}.dart       ← 1 barrel file
```

---

## Anti-pattern: feature in `shared/`

```
❌ BAD - entire feature misplaced in shared
robots/shared/
├── move_robot_button.dart      ← this is a feature, not shared
├── move_robot_dialog.dart
├── move_robot_command.dart
└── robot_view.dart             ← this is correctly shared

✅ GOOD
robots/shared/
├── robot_view.dart
└── robot_card.dart

robots/_move_robot/             ← feature isolated
├── _move_robot_dialog.dart
├── _application/_move_robot_cubit.dart
└── move_robot_button.dart      ← public entry
```

---

## Feature isolation

Features cannot import private files from other features. `shared/` cannot import feature private files. When a feature needs to reach into another's internals, the answer is either:

- (a) **Promote** the needed thing to the other feature's public API, or
- (b) **Move it** to `shared/`.

Never: bypass barrels, import `_*.dart` files from outside the owning feature.

---

## Context shared (`{context}/shared/`) vs App shared (`flo/lib/shared/`)

### `{context}/shared/` — used by 2+ features within the context

- Context-wide data sources: `{entities}_cubit.dart`, `{entity}_view_cubit.dart`
- Context-wide view models (`{entity}_view.dart`)
- Context-wide widgets (`RobotCard`)

### `flo/lib/shared/` — used by 2+ bounded contexts

- App-wide utilities: `FloRoutes`, `FloNavigation`
- App-wide widgets: `FloCard`, `FloButton`
- App-wide services: theme, router, scaffold

---

## Widget graduation path

A widget graduates when another feature/context/app needs it. **Don't pre-promote.**

| Level | Location | Example | When |
|---|---|---|---|
| Feature-specific | `_move_robot/presentation/` | `MoveRobotButton` | Initial creation |
| Context-shared | `robots/shared/presentation/` | `RobotCard` | 2+ features in same context need it |
| App-shared | `flo/lib/shared/presentation/` | `FloCard` | 2+ bounded contexts need it |
| Library | `simpl-flutter-widgets` | `SimplCard` | Used across apps |

---

## Environment exception

`flo/lib/shared/infrastructure/environment/` uses a factory pattern with multiple classes. This is OK — it's infrastructure, not application code.

---

## `application/` and `domain/` folders

Use when those components exist. **Don't force empty folders.** A feature that has only presentation code should not create empty `application/` and `domain/` folders.
