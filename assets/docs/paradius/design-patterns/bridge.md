# Bridge

- **Category**: Structural
- **Also known as**: —
- **Source**: https://refactoring.guru/design-patterns/bridge

## Intent

Splits a large class or set of related classes into two hierarchies — abstraction and implementation — developed independently.

## Problem

Extending in two orthogonal dimensions (shape × color, GUI × API) causes a geometric explosion of subclass combinations.

## Solution

Extract one dimension into another hierarchy and compose: the abstraction holds a reference to the implementation and delegates; both evolve independently.

## Applicability

- A monolithic class has variants across several independent dimensions.
- You need to extend along orthogonal dimensions without multiplying classes.
- You want to swap implementations at runtime (replace the bridged object).

## Pros

- Platforms and abstractions remain independent; the client uses high-level layers without details; Open/Closed and SRP.

## Cons

- Can complicate a class that was already cohesive.

## Relations

- Bridge, State, Strategy (and a bit of Adapter) share composition but solve different problems.
- Abstract Factory + Bridge when certain abstractions only work with specific implementations.
- Builder + Bridge: the director acts as abstraction, builders as implementations.
