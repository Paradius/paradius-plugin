# Proxy

- **Category**: Structural
- **Also known as**: —
- **Source**: https://refactoring.guru/design-patterns/proxy

## Intent

Lets you provide a substitute or placeholder for another object; controls access and can run logic before/after the request reaches the real object.

## Problem

Heavy objects consume resources even when not always used; or you cannot add lazy init/cache inside a third-party class.

## Solution

A proxy with the same interface as the service; it delegates after lazy init, caching, logging, access control, etc.

## Applicability

- Lazy initialization, protection proxy, remote proxy, logging, caching, smart references.

## Pros

- Controls the service's lifecycle without the client noticing; Open/Closed for new proxies.

## Cons

- More classes; potential extra latency.

## Relations

- Adapter vs Proxy vs Decorator: different interface / same interface / enhanced interface.
- Facade is similar to Proxy in that it wraps complexity; Decorator vs Proxy: the client controls the decorator stack, while the proxy typically manages the service itself.
