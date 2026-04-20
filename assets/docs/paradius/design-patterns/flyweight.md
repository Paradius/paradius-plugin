# Flyweight

- **Category**: Structural
- **Also known as**: Cache
- **Source**: https://refactoring.guru/design-patterns/flyweight

## Intent

Lets you fit more objects into RAM by sharing common parts of state between multiple objects.

## Problem

Thousands of similar objects (particles) duplicate heavy intrinsic data and exhaust memory.

## Solution

Separate intrinsic state (shared, immutable inside the flyweight) from extrinsic state (context); a factory/pool returns reused flyweights.

## Applicability

- Huge numbers of objects barely fit in RAM and share duplicable state.

## Pros

- Massive RAM savings when it applies.

## Cons

- Recomputing context may cost CPU; code becomes harder to follow.

## Relations

- Shared Composite leaves can be Flyweights.
- Flyweight ≠ Singleton: several flyweights with different intrinsic state; a Singleton can be mutable, while a flyweight is typically immutable as a rule.
