# Facade

- **Category**: Structural
- **Also known as**: —
- **Source**: https://refactoring.guru/design-patterns/facade

## Intent

Provides a simplified interface to a library, framework, or any complex set of classes.

## Problem

Initializing many objects with the correct order and dependencies couples business logic to the subsystem.

## Solution

A facade class with high-level methods orchestrates the subsystem; the client sees only the facade (sometimes several auxiliary facades).

## Applicability

- You need limited but clear access to a complex subsystem.
- You want subsystem layers with explicit entry points.

## Pros

- Isolates the client from the subsystem's complexity.

## Cons

- The facade can turn into a god object coupled to everything.

## Relations

- Facade defines a new interface; Adapter adapts an existing one.
- Abstract Factory can hide creation the way Facade hides usage.
- Flyweight produces many small objects; Facade produces one that represents the subsystem; Facade is often a Singleton; similar to Proxy but with a different intent.
