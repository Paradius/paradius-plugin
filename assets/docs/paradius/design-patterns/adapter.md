# Adapter

- **Category**: Structural
- **Also known as**: Wrapper
- **Source**: https://refactoring.guru/design-patterns/adapter

## Intent

Allows objects with incompatible interfaces to collaborate.

## Problem

One component expects a format or API (e.g. JSON) and another only produces a different one (XML); you cannot or do not want to rewrite the library.

## Solution

An adapter implements the interface the client expects and translates calls to the real service (composition or multiple inheritance depending on the language).

## Applicability

- You want to use an existing class whose interface does not fit the rest of the code.
- You want to reuse several subclasses without common functionality in the parent (compose adapters).

## Pros

- Single Responsibility for the translation; Open/Closed for new adapters.

## Cons

- Extra interface and class complexity; sometimes it is simpler to adjust the service directly.

## Relations

- Bridge is designed upfront; Adapter fixes existing code.
- Adapter changes the interface; Decorator keeps or extends it; Proxy keeps the same interface as the service.
- Facade defines a new interface for a subsystem; Adapter makes an existing interface usable.
