# Abstract Factory

- **Category**: Creational
- **Also known as**: —
- **Source**: https://refactoring.guru/design-patterns/abstract-factory

## Intent

Lets you produce families of related objects without specifying their concrete classes.

## Problem

You need objects that "match" within a family (e.g. Modern vs Victorian furniture) without coupling the client to concrete classes or rewriting the core every time the catalog changes.

## Solution

Abstract product interfaces plus a factory with creation methods for each product in the family; one concrete factory per variant; the client only uses interfaces.

## Applicability

- Your code must work with several families of related products without depending on concrete classes.
- You want to avoid combining incompatible variants with each other.
- A class is mixing many Factory Methods and losing its single responsibility.

## Pros

- Products coming out of the same factory are compatible with each other.
- Avoids coupling between client and concrete products.
- Single Responsibility and Open/Closed for new variants.

## Cons

- More interfaces and classes than a small problem justifies.

## Relations

- Typical evolution: Factory Method → Abstract Factory / Prototype / Builder.
- Builder constructs step by step; Abstract Factory returns ready-made families.
- Abstract Factory can be combined with Bridge; sometimes it replaces Facade to hide creation.
