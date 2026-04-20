# Singleton

- **Category**: Creational
- **Also known as**: —
- **Source**: https://refactoring.guru/design-patterns/singleton

## Intent

Ensures a class has only one instance and provides a global access point to it.

## Problem

You need to control access to a shared resource (DB, file) and avoid unsafe global variables; the normal constructor always creates new instances.

## Solution

Private constructor plus a static creation method that caches the instance in a static field; subsequent calls return the same instance.

## Applicability

- A single shared instance must exist for the whole program.
- You need stricter control over that single object than a plain global variable provides.

## Pros

- Guarantees a single instance and a controlled global access point.
- Lazy initialization on first use.

## Cons

- Violates SRP (two concerns at once); can mask bad design; thread safety requires care; mocking in tests is awkward.

## Relations

- Facade often becomes a Singleton.
- Flyweight is not a Singleton: many instances with different intrinsic state.
- Abstract Factory, Builder, and Prototype can be implemented as Singletons.
