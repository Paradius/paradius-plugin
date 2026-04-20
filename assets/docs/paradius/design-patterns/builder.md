# Builder

- **Category**: Creational
- **Also known as**: —
- **Source**: https://refactoring.guru/design-patterns/builder

## Intent

Lets you construct complex objects step by step and produce different representations using the same construction code.

## Problem

Objects with many nested fields lead to huge constructors, telescoping overloads, or an explosion of subclasses for every combination.

## Solution

Extract construction into builder objects with steps (`buildWalls`, etc.); optionally a director fixes the order; the product can stay hidden until construction finishes.

## Applicability

- You want to eliminate a "telescoping constructor" with many optional parameters.
- You need different representations of the same construction process (similar steps, different details).
- You are building Composite trees or other complex objects step by step.

## Pros

- Incremental construction, with deferred or recursive steps.
- The construction flow can be reused across representations.
- Isolates complex construction from the product's logic.

## Cons

- Increases the number of classes and the overall complexity.

## Relations

- Abstract Factory returns products immediately; Builder allows extra steps before delivery.
- Builder helps construct Composite trees; it can be combined with Bridge (director = abstraction).
- Abstract Factory, Builder, and Prototype are sometimes implemented as Singleton.
