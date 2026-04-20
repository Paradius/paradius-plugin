# Iterator

- **Category**: Behavioral
- **Also known as**: —
- **Source**: https://refactoring.guru/design-patterns/iterator

## Intent

Lets you traverse elements of a collection without exposing its underlying representation.

## Problem

Lists, trees, and graphs expose different traversals; pushing all algorithms into the collection overloads it and couples clients.

## Solution

An iterator object carries the traversal algorithm and its own state; multiple iterators can run concurrently over the same collection.

## Applicability

- The structure is complex under the hood and you want to hide or protect it.
- You want to reduce duplication of complex loops.
- You want to traverse heterogeneous structures through generic interfaces.

## Pros

- SRP for traversals; Open/Closed; parallel and deferred iteration.

## Cons

- Overkill for trivial collections; sometimes less efficient than direct specialized access.

## Relations

- Factory Method can return iterators via a collection subclass.
- Memento stores iteration state.
- Visitor + Iterator operate over complex structures together.
