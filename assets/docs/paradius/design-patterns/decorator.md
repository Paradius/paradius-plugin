# Decorator

- **Category**: Structural
- **Also known as**: Wrapper
- **Source**: https://refactoring.guru/design-patterns/decorator

## Intent

Lets you attach new behaviors to objects by placing them inside wrapper objects that contain the behaviors.

## Problem

Creating subclasses for every notification combination (email, SMS, Slack) explodes; inheritance is static and cannot combine behaviors at runtime.

## Solution

Wrappers implement the same interface as the component, delegate to it, and add logic before/after; they stack as layers.

## Applicability

- You need extra responsibilities at runtime without breaking clients.
- Extending via inheritance is awkward or impossible (e.g. `final`).

## Pros

- Behavior extensible and combinable at runtime; SRP by splitting variants.

## Cons

- Hard to remove a wrapper from the middle; order can matter; initial configuration can be ugly.

## Relations

- Adapter changes the interface; Decorator keeps or extends it; Proxy keeps the same interface without optional client-stacked enhancements.
- CoR vs Decorator: handlers are independent and can short-circuit; decorators preserve the flow and interface.
- Decorator vs Composite: one child vs many; Strategy changes the "interior", Decorator the "outer skin".
