# Visitor

- **Category**: Behavioral
- **Also known as**: —
- **Source**: https://refactoring.guru/design-patterns/visitor

## Intent

Lets you separate algorithms from the objects on which they operate.

## Problem

Exporting XML by touching every class in the graph violates SRP and risks production; new formats force you to reopen fragile classes.

## Solution

`accept(visitor)` on elements; double dispatch to `visitConcrete` on the visitor; new behaviors become new visitors.

## Applicability

- An operation over all nodes of a complex structure.
- Moving auxiliary behaviors out of core classes.
- Behavior that only applies to some classes of the hierarchy.

## Pros

- Open/Closed for new operations; SRP; the visitor can accumulate state while traversing.

## Cons

- Every new element type forces updating all visitors; accessing private state may force hacks.

## Relations

- Visitor is a "powerful Command" that operates across multiple classes.
- Visitor over Composite; Visitor + Iterator to traverse and operate.
