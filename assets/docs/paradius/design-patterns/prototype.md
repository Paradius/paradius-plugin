# Prototype

- **Category**: Creational
- **Also known as**: Clone
- **Source**: https://refactoring.guru/design-patterns/prototype

## Intent

Lets you copy existing objects without making your code dependent on their classes.

## Problem

Copying "from the outside" fails with private fields and couples the code to the concrete class when you only know an interface.

## Solution

Delegate cloning to the object itself via a common interface (`clone`); the prototype may live in a registry of pre-configured prototypes.

## Applicability

- The code must not depend on the concrete classes of the objects to copy (e.g. third-party objects behind an interface).
- You want to reduce subclasses that differ only in initialization presets.

## Pros

- Cloning without coupling to concrete classes.
- An alternative to subclassing when many preset configurations exist.
- Useful when cloning is cheaper than reconstructing.

## Cons

- Cloning objects with circular references is tricky.

## Relations

- Abstract Factory can compose its methods using Prototype.
- Prototype helps store copies of Commands in a history.
- Composite + Decorator often benefit from cloning structures; Prototype vs Factory Method trades heavy init through inheritance for lightweight copies.
