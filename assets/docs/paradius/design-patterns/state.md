# State

- **Category**: Behavioral
- **Also known as**: —
- **Source**: https://refactoring.guru/design-patterns/state

## Intent

Lets an object alter behavior when its internal state changes, as if it changed class.

## Problem

Giant `switch`/`if` blocks keyed on state in every method; adding a state breaks the entire file.

## Solution

State classes share a common interface; the context delegates to the current state; transitions can move between states.

## Applicability

- Many states with behavior that varies by state; massive conditionals; duplication inside state machines.

## Pros

- SRP per state; Open/Closed; eliminates monolithic conditionals.

## Cons

- Overkill when there are only a few stable transitions.

## Relations

- State as an extension of Strategy: states can know each other and mutate the context; Strategy implementations are typically mutually unaware.
