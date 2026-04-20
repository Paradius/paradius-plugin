# Factory Method

- **Category**: Creational
- **Also known as**: Virtual Constructor
- **Source**: https://refactoring.guru/design-patterns/factory-method

## Intent

Provides an interface for creating objects in a superclass, but allows subclasses to alter the type of objects that will be created.

## Problem

When the codebase is coupled to concrete classes (e.g. only `Truck`), adding variants (`Ship`, `Train`) forces invasive conditionals and changes everywhere; direct `new` calls spread the pain.

## Solution

Replace direct construction with a factory method subclasses override; products share a common interface so clients depend on abstractions, not concrete types.

## Applicability

- You do not know in advance the exact types and dependencies the code must work with.
- You want users of your library to extend internal components via subclasses.
- You want to reuse expensive objects (pool/cache) managed by the factory method.

## Pros

- Avoids tight coupling between the creator and the concrete products.
- Single Responsibility: creation is concentrated in one place.
- Open/Closed: new products can be added without breaking existing clients.

## Cons

- Many subclasses; only worth it when a creator hierarchy already exists or growth is anticipated.

## Relations

- Many designs start with Factory Method and evolve toward Abstract Factory, Prototype, or Builder.
- Abstract Factory is often composed of several Factory Methods.
- Factory Method is a specialization of Template Method and can be a step of a larger Template Method.
