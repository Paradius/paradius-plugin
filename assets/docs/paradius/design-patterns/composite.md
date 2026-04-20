# Composite

- **Category**: Structural
- **Also known as**: Object Tree
- **Source**: https://refactoring.guru/design-patterns/composite

## Intent

Lets you compose objects into tree structures and work with them as if they were individual objects.

## Problem

Orders with products and nested boxes: computing the price without knowing concrete types or depth makes a single direct loop unworkable.

## Solution

A common interface with a recursive operation: leaves return their value; composites delegate to their children and aggregate.

## Applicability

- The model is a tree (containers + leaves).
- The client must treat simple and composite elements uniformly.

## Pros

- Polymorphism and recursion over complex trees; Open/Closed for new node types.

## Cons

- A common interface can force excessive generalization when leaves and containers differ too much.

## Relations

- Builder constructs Composite trees recursively.
- Chain of Responsibility can follow parent links inside a Composite.
- Iterator and Visitor traverse Composite; Flyweight suits shared leaves; Decorator can extend a specific node.
