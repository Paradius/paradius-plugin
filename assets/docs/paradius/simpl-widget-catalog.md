# SIMPL widget catalog

Complete mapping of native Flutter widgets to their `Simpl*` equivalents. Rule `06-simpl-color-icon-system` points here when a quick replacement table isn't enough.

**Rule**: always prefer `Simpl*` widgets over native Flutter when available. When no Simpl widget exists → STOP and ASK.

---

## Typography (`simpl-flutter-core`)

| Native | Simpl replacement | Notes |
|---|---|---|
| `Text` | `SimplText` | Design-system tokens, config merging |
| `RichText` | `SimplText` + `SimplTextSpan` | Multi-style text |
| `SelectableText` | `SimplText(isSelectable: true)` | Same API surface |

```dart
// ❌
Text('Hello', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold))

// ✅
SimplText('Hello', token: SimplTextStyles.titleMedium)
SimplText('Hello', token: SimplTextStyles.bodyLarge, color: SimplColors.primary)
```

---

## Buttons (`simpl-flutter-widgets`)

| Native | Simpl replacement | Notes |
|---|---|---|
| `FloatingActionButton` | `SimplFloatingActionButton` | `SimplIconData`, loading states |
| `ElevatedButton` | `SimplButton` | `SimplButtonStyleConfig` |
| `IconButton` | `SimplIconButton` | `SimplIconData` |
| `PopupMenuButton` | `SimplMenuButton` | With `SimplMenuItem` |

```dart
// ❌
FloatingActionButton(onPressed: onPressed, child: Icon(Icons.lock))

// ✅
SimplFloatingActionButton(heroTag: 'action', icon: SimplSolidIconInstances.lock, onPressed: onPressed)
```

---

## Icons (`simpl-flutter-core`)

| Native | Simpl replacement |
|---|---|
| `Icon(Icons.*)` | `SimplIconView` + `SimplSolidIconInstances.*` |
| Custom icon | `SimplIconData.solid` / `.duo` / `.svg` / `.vec` |

### Icon data classes

| Class | Contains | Location |
|---|---|---|
| `SimplSolidIcons` | `IconData` constants | `simpl-flutter-core/lib/design_system/icons/simpl_solid_icons.dart` |
| `SimplSolidIconInstances` | `SimplIconData.solid` instances | `simpl-flutter-core/lib/design_system/icons/instances/simpl_solid_icon_instances.dart` |
| `SimplDuoIcons` | `IconData` (primary + secondary) | `simpl-flutter-core/lib/design_system/icons/simpl_duo_icons.dart` |
| `SimplDuoIconInstances` | `SimplIconData.duo` instances | `simpl-flutter-core/lib/design_system/icons/instances/simpl_duo_icon_instances.dart` |

```dart
SimplIconView(icon: SimplSolidIconInstances.robot)
SimplIconView(icon: SimplDuoIconInstances.robot)
Icon(SimplSolidIcons.robot)   // when you need raw IconData
```

> Note: older code / some rules refer to `SimplSolidIconData` and `SimplDuoIconData` as the instance entry points. Current production code (`flo/lib/**`) uses the `*Instances` classes — match what `flo` uses.

### Duo icons

```dart
SimplIconView(
  icon: SimplDuoIconInstances.robot,
  config: SimplIconViewConfig(
    color: SimplColors.primary,               // primary layer
    secondaryColor: SimplOnSurface.opacity05, // secondary layer
  ),
)
```

### IconTheme inheritance

```dart
IconTheme(
  data: IconThemeData(color: Colors.blue),
  child: Column(children: [
    SimplIconView(icon: icon1),  // blue
    SimplIconView(icon: icon2),  // blue
  ]),
)
```

Color resolution: `config.color` → `IconTheme.of(context).color` → `SimplColors.onSurface`.

### Anti-patterns

```dart
// ❌ color stored in data
final icon = SimplIconData.solid(icon: Icons.home, color: Colors.blue);

// ✅ color at render time
SimplIconView(
  icon: SimplIconData.solid(icon: Icons.home),
  config: SimplIconViewConfig(color: Colors.blue),
)

// ❌ arbitrary pixel sizes
SimplIconView(icon: icon, config: SimplIconViewConfig(size: Size(24, 24)))

// ✅ semantic sizing via config enum
SimplIconView(
  icon: icon,
  config: SimplIconViewConfig(size: SimplIconSize.medium),
)
```

---

## Surfaces (`simpl-flutter-widgets`)

| Native | Simpl replacement |
|---|---|
| `Card` | `SimplCard` |
| `ListTile` | `SimplListTile` |
| `ExpansionTile` | `SimplExpansionTile` |

---

## Inputs (`simpl-flutter-widgets`)

| Native | Simpl replacement |
|---|---|
| `TextField` | `SimplTextFormField` |
| `Checkbox` | `SimplCheckbox` |
| `Switch` | `SimplSwitch` |
| `DropdownButton` | `SimplDropdown` |
| `SegmentedButton` | `SimplSegmentedButton` |
| `Chip` | `SimplChip` |

---

## Overlays (`simpl-flutter-widgets`)

| Native | Simpl replacement | Notes |
|---|---|---|
| `showDialog` | `SimplDialog.showSimplDialog()` | Blurred barrier |
| `showBottomSheet` | `SimplBottomSheet.showBottomSheet()` | Consistent styling |
| `SnackBar` | `context.showSuccessSnackBar()` / `showErrorSnackBar()` / `showWarningSnackbar()` | Extension methods |
| `AlertDialog` | `SimplDialog` / `SimplAlertDialogSkin` | Design-system styling |

---

## Loading / decorative

| Native | Simpl replacement | Location |
|---|---|---|
| `CircularProgressIndicator` | `SimplCircularIndicator.small()` / `.medium()` / `.large()` | `simpl-flutter-widgets` |
| `Divider` | `SimplGlowDivider` | `simpl-flutter-core/lib/design_system/widgets/simpl_glow_divider.dart` |

---

## App structure

| Native | Simpl replacement |
|---|---|
| `AppBar` | `SimplAppBar` |

---

## Animation

| Native | Simpl replacement |
|---|---|
| `AnimatedSwitcher` | `SimplSlideSwitcher` |
| `RotationTransition` | `SimplSmoothRotation` |

---

## Command buttons (`simpl-flutter-mqtt`)

| Need | Widget | Location |
|---|---|---|
| Button wired to a `SimplCommandCubit` with pending/success/failure/timeout | `SimplCommandConsumer` | `simpl-flutter-mqtt/lib/widgets/simpl_command_consumer.dart` |

Even though it's a widget, it lives in `simpl-flutter-mqtt` (not `simpl-flutter-widgets`) because it's tightly coupled to the command/MQTT lifecycle. Import from `package:simpl_flutter_mqtt/simpl_flutter_mqtt.dart`.

---

## Forms

| Native | Simpl replacement | Notes |
|---|---|---|
| `Form` | `SimplForm` | State via `SimplFormCubit` |
| `FormField` | `SimplFormField` | Category support |
| Complex multi-level | `SimplHierarchicalForm` | |

---

## Map

| Need | Simpl solution |
|---|---|
| Custom map | `SimplMap` + layer system |
| Map layer | `SimplBaseMapLayer<T, C>` |
| Warehouse display | `SimplWarehouseLayer` |

Each layer is self-contained — **never** manage a layer's UI from the enclosing page. See `SimplBaseMapLayer.buildControls()`.

---

## When to ASK

```
"I need [X]. I don't see a Simpl widget for this.
 - Is there one I'm missing?
 - Should I use native Flutter here?
 - Is this common enough to warrant creating a Simpl widget?"
```

Always ask when: using native `Text` for styled content, native buttons, custom loading indicator, custom form component, creating a dialog/sheet. If it's a **standard** UI pattern, Simpl likely has it. If **very specific**, native may be acceptable — ASK first.

### When native IS acceptable

- Icon doesn't exist in `SimplSolidIconData` → use `SimplIconData.solid(icon: Icons.*)`.
- Third-party widget requires a native Flutter widget.
- Performance-critical animation (measure first).
- Platform-specific functionality.

---

## Quick reference

**Colors**
- Base: `SimplColors.{name}` (camelCase)
- Opacity: `Simpl{Name}.opacity{XX}`
- Never: `.withOpacity()`, `Color(0xFF...)`, uppercase legacy names

**Icons**
- Data: `SimplIconData` (no color, const)
- View: `SimplIconView` (resolves color)
- Generated instances: `SimplSolidIconInstances.{name}`, `SimplDuoIconInstances.{name}`
- Sizes: `SimplIconViewConfig(size: SimplIconSize.{small|medium|large|extraLarge})` — **no** named constructors on `SimplIconView`

**Cheat sheet**
- FAB → `SimplFloatingActionButton`
- Loading → `SimplCircularIndicator`
- Icon → `SimplIconView`
- Text → `SimplText`
- Button → `SimplButton` / `SimplIconButton` / `SimplMenuButton`
- Surface → `SimplCard` / `SimplListTile` / `SimplExpansionTile`
- Overlay → `SimplDialog` / `SimplBottomSheet` / `context.show*SnackBar()`
- Form → `SimplForm` / `SimplTextFormField`
