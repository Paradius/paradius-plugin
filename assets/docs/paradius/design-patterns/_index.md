# Design Patterns Index

22 mini-guides distilled from [refactoring.guru](https://refactoring.guru/design-patterns) (English source).
**Snapshot**: 2026-04-18.

**Load pattern**: read this index first. Load 2-4 specific pattern files on-demand based on the task. Do NOT load all 22 at once.

## Creational (5)

| Pattern | Trade-off (1-line) | Breaks when | File |
|---|---|---|---|
| Factory Method | Decouples client from concrete products via subclass overrides | Only one product family and no growth expected | [factory-method.md](./factory-method.md) |
| Abstract Factory | Guarantees compatible product families, one factory per variant | Single product, no family concept | [abstract-factory.md](./abstract-factory.md) |
| Builder | Constructs complex objects step-by-step with optional director | Object is simple (few fields, no variants) | [builder.md](./builder.md) |
| Prototype | Clones via instance method, avoids coupling to concrete classes | Objects have circular refs or cheap to reconstruct | [prototype.md](./prototype.md) |
| Singleton | One instance, global controlled access | Testability matters, thread safety is hard, hides bad design | [singleton.md](./singleton.md) |

## Structural (7)

| Pattern | Trade-off (1-line) | Breaks when | File |
|---|---|---|---|
| Adapter | Translates between incompatible interfaces via wrapper | You can modify the service directly | [adapter.md](./adapter.md) |
| Bridge | Splits orthogonal dimensions into two independent hierarchies | Class has only one dimension of variation | [bridge.md](./bridge.md) |
| Composite | Uniform treatment of leaves and containers via recursive interface | Leaves and containers differ too much to share interface | [composite.md](./composite.md) |
| Decorator | Stackable behavior wrappers preserving interface | Need to remove a wrapper from the middle, or order matters unpredictably | [decorator.md](./decorator.md) |
| Facade | Simplified high-level interface over complex subsystem | Facade degenerates into god object coupling everything | [facade.md](./facade.md) |
| Flyweight | Shares intrinsic state to fit more objects in RAM | Context recomputation CPU cost exceeds memory savings | [flyweight.md](./flyweight.md) |
| Proxy | Same interface substitute for lazy/access-control/caching | Adds latency and extra class when direct access suffices | [proxy.md](./proxy.md) |

## Behavioral (10)

| Pattern | Trade-off (1-line) | Breaks when | File |
|---|---|---|---|
| Chain of Responsibility | Handlers in chain, each decides process-or-forward | Requests can silently go unhandled | [chain-of-responsibility.md](./chain-of-responsibility.md) |
| Command | Request-as-object enables queue/log/undo | Adds layer when direct method calls suffice | [command.md](./command.md) |
| Iterator | Encapsulates traversal logic with own state | Collection is trivial (plain array) | [iterator.md](./iterator.md) |
| Mediator | Components talk only via central mediator | Mediator grows into god object | [mediator.md](./mediator.md) |
| Memento | Save/restore state without breaking encapsulation | Many snapshots burn RAM, or lifecycle is unclear | [memento.md](./memento.md) |
| Observer | Subscription-based event notification | Notification order is unpredictable and matters | [observer.md](./observer.md) |
| State | Object changes behavior via state classes | Only a few stable transitions — overkill | [state.md](./state.md) |
| Strategy | Interchangeable algorithms via composition | Plain functions / lambdas would suffice | [strategy.md](./strategy.md) |
| Template Method | Superclass skeleton with overridable steps | Skeleton is too rigid for client needs | [template-method.md](./template-method.md) |
| Visitor | Separate algorithms from elements via double-dispatch | Adding new element types forces updating all visitors | [visitor.md](./visitor.md) |

## Usage

- For pattern depth (pseudocode, language-specific examples), use the `context7` MCP or the refactoring.guru URL in each file.
- Source is English and canonical; all per-pattern files in this folder are also English.
