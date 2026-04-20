# Mediator

- **Category**: Behavioral
- **Also known as**: Intermediary, Controller
- **Source**: https://refactoring.guru/design-patterns/mediator

## Intent

Reduces chaotic dependencies by forcing objects to collaborate only through a mediator.

## Problem

UI controls with many direct interdependencies make classes non-reusable and fragile.

## Solution

Components only notify the mediator; the mediator orchestrates who reacts; components do not know each other.

## Applicability

- Classes are hard to change because of mutual coupling.
- Components are not reusable due to cross dependencies.
- Many subclasses exist only to combine basic behavior.

## Pros

- Centralized communication; Open/Closed for new mediators; components become more reusable.

## Cons

- The mediator can degenerate into a god object.

## Relations

- Facade simplifies a subsystem without controlling communication; Mediator centralizes how components talk.
- Observer can implement Mediator (the mediator acts as publisher); compared to pure Observer: centralized dependencies vs distributed dynamic subscriptions.
