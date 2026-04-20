# Command

- **Category**: Behavioral
- **Also known as**: Action, Transaction
- **Source**: https://refactoring.guru/design-patterns/command

## Intent

Turns a request into a stand-alone object with all request information, enabling parameterization, queuing, logging, and undo.

## Problem

Button subclasses per action, duplication across toolbar/menu/shortcuts, and GUI code coupled to business logic.

## Solution

Command objects with an execution method; the GUI triggers commands; the same commands are reusable; a history enables undo.

## Applicability

- Parameterize objects with operations; queues, scheduling, remote execution; reversible operations (undo).

## Pros

- Decouples invoker from receiver; supports undo/redo; enables macro-command composition.

## Cons

- Adds an extra layer between existing layers.

## Relations

- Command + Memento for robust undo.
- Command vs Strategy: Command encapsulates any operation as an object; Strategy swaps algorithms inside a context.
- Visitor can be seen as a "powerful Command" applied across many classes.
