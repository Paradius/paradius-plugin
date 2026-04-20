# Strategy

- **Category**: Behavioral
- **Also known as**: —
- **Source**: https://refactoring.guru/design-patterns/strategy

## Intent

Defines a family of algorithms, encapsulates each one, and makes them interchangeable.

## Problem

A navigator class grows with each routing algorithm; changes to one algorithm risk breaking the rest.

## Solution

The context keeps a reference to a strategy and delegates; the client injects the appropriate strategy.

## Applicability

- Algorithm variants that are interchangeable at runtime.
- Many similar classes that only differ in one behavior.
- A massive `switch` over variants of the same algorithm.

## Pros

- Runtime swapping; algorithm isolation; Open/Closed.

## Cons

- The client must know about the strategies; sometimes anonymous functions are enough without extra classes.

## Relations

- Template Method (inheritance, static at the class level) vs Strategy (composition, runtime).
- Decorator changes the "skin"; Strategy changes the "interior".
- State extends Strategy with transitions between states.
