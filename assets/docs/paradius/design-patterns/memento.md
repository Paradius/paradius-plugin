# Memento

- **Category**: Behavioral
- **Also known as**: Snapshot
- **Source**: https://refactoring.guru/design-patterns/memento

## Intent

Lets you save and restore an object's previous state without revealing implementation details.

## Problem

Undo via external snapshots breaks encapsulation or exposes every field; duplicating state in containers couples them to the editor's internals.

## Solution

The originator creates opaque mementos; the caretaker stacks them; only the originator restores state from the memento.

## Applicability

- Snapshots for undo or transactions/rollback.
- You do not want to violate encapsulation to read private state.

## Pros

- Snapshots without exposing internals; the caretaker can manage the history.

## Cons

- RAM pressure when there are many mementos; lifecycle of obsolete mementos; dynamic languages do not guarantee immutability of the stored state.

## Relations

- Command + Memento for undo.
- Iterator + Memento to preserve iteration state.
- Prototype as a simpler alternative when the state is easy to clone.
