# Chain of Responsibility

- **Category**: Behavioral
- **Also known as**: CoR, Chain of Command
- **Source**: https://refactoring.guru/design-patterns/chain-of-responsibility

## Intent

Lets you pass requests along a chain of handlers; each handler processes or forwards.

## Problem

Sequential checks (auth, validation, rate limit, cache) pile up into a coupled block and get duplicated when reused.

## Solution

One handler per responsibility, linked in a chain; each decides to process and/or forward; a shared interface lets you compose the chain at runtime.

## Applicability

- Various request types and handlers, with an order or set that is not known in advance.
- A handler order must be respected, or handlers/order must change at runtime.

## Pros

- Explicit order; SRP; Open/Closed for new handlers.

## Cons

- Some requests can end up unhandled.

## Relations

- CoR, Command, Mediator, and Observer connect senders and receivers in different ways.
- Handlers can be Commands; a request can flow as a Command through the chain.
- CoR and Decorator share recursive composition but have different semantics.
