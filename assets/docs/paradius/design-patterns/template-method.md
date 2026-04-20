# Template Method

- **Category**: Behavioral
- **Also known as**: —
- **Source**: https://refactoring.guru/design-patterns/template-method

## Intent

Defines the skeleton of an algorithm in the superclass but lets subclasses override specific steps without changing its structure.

## Problem

PDF/DOC/CSV parsers duplicate the overall flow except for specific steps; clients end up full of type-based conditionals.

## Solution

A template method calls the steps; steps are abstract or optional (hooks); subclasses only override steps.

## Applicability

- Allow extending only parts of the algorithm while keeping the skeleton.
- Several classes share nearly identical algorithms except for small fragments.

## Pros

- Fine-grained control over extensions; less duplication in the superclass.

## Cons

- Clients are constrained by the skeleton; Liskov risks in hooks; maintenance gets harder as steps multiply.

## Relations

- Factory Method is a specialization of Template Method and can be a step inside one.
