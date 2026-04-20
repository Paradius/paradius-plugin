# Observer

- **Category**: Behavioral
- **Also known as**: Event-Subscriber, Listener
- **Source**: https://refactoring.guru/design-patterns/observer

## Intent

Defines a subscription mechanism to notify multiple objects about events happening to the object they observe.

## Problem

A client polling vs a store spamming everyone; you need selective interest and pushed events.

## Solution

A publisher keeps a subscriber list with subscribe/unsubscribe methods; when state changes it notifies subscribers through a common interface.

## Applicability

- Changes in one object must propagate to a dynamic set of dependents.
- Temporary or conditional observers.

## Pros

- Open/Closed for new subscribers; dynamic relations at runtime.

## Cons

- Notification order is not guaranteed.

## Relations

- Mediator vs Observer: centralized vs dynamic connections; sometimes Mediator is implemented with Observer.
