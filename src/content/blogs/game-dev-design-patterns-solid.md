---
title: "Game Dev Design Patterns and SOLID: A Practical Field Guide"
date: 2026-12-23
description: "A practical tour of SOLID principles and 11 design patterns for game developers, distilled from Unity's e-book and other trusted sources."
tags: ["game-development", "design-patterns", "solid", "unity", "csharp", "architecture"]
---

![SOLID principles and 11 game design patterns overview](./media/game-dev-design-patterns-solid-map.svg)

Every game starts small. A player capsule, a floor, maybe a gun that fires a prefab. Then the features arrive: abilities, power-ups, save data, enemies that need to patrol, three menus that need to know whether the boss is dead, a shooter that spawns 300 bullets and suddenly stutters whenever the garbage collector wakes up.

Most of the pain we feel at that point is not a math problem. It is a *design* problem. Code that was quick to write becomes hard to change because everything knows about everything else.

This post is a field guide to the two things that helped me most: **SOLID principles** and **design patterns for game development**. The backbone is Unity's free e-book, *Level up your code with design patterns and SOLID* (the Unity 6 preview edition by Wilmer Lin and the Unity team). I've added notes from Robert Nystrom's *Game Programming Patterns*, Refactoring.Guru, Robert C. Martin's original SOLID paper, and other game-dev sources — links at the end.

A note before we start, because the e-book repeats it and it matters: **patterns are not rules.** The best filter is KISS — Keep It Simple, Stupid. If a pattern does not solve a real pain point in your project, you do not need it yet.

## The big picture

SOLID is a set of five design principles for keeping object-oriented code understandable, flexible, and maintainable. Design patterns are named, reusable blueprints for common problems. The relationship is simple:

- **SOLID** tells you what "good design" looks like — one job per class, depend on abstractions, and so on.
- **Design patterns** give you battle-tested shapes you can reach for when you hit a recurring problem — spawning varied objects, undoable input, state-heavy AI, UI that needs to stay in sync with gameplay data.

Patterns are also a shared vocabulary. Saying "that's a plain old object pool" saves a meeting. Recognizing them in a framework also makes that framework easier to learn.

## SOLID, explained with game code

SOLID was assembled by Robert C. Martin in his 2000 paper *Design Principles and Design Patterns*; the acronym itself was later coined by Michael Feathers. Some of the underlying ideas are older: Bertrand Meyer named the open/closed principle in 1988, and Barbara Liskov introduced the substitution idea in 1987.

Here is the quick version:

| Letter | Principle | One-line summary |
| --- | --- | --- |
| **S** | Single Responsibility | A class should have one job and one reason to change. |
| **O** | Open/Closed | Open for extension, closed for modification. |
| **L** | Liskov Substitution | Subclasses must work anywhere their base class works. |
| **I** | Interface Segregation | Don't force clients to depend on methods they don't use. |
| **D** | Dependency Inversion | Depend on abstractions, not concrete implementations. |

### S — Single Responsibility Principle (SRP)

*One class, one reason to change.*

The fastest way to understand SRP in games is to look at Unity itself. A GameObject is not one giant class. It is a collection of small components: a `Transform`, a `MeshFilter`, a `Renderer`, a `Rigidbody`. Each component does one thing well.

Then we write a `Player` script and ruin it. Here is the unrefactored version from the Unity e-book:

```csharp
public class UnrefactoredPlayer : MonoBehaviour
{
    [SerializeField] private string inputAxisName;
    [SerializeField] private float positionMultiplier;
    private float yPosition;
    private AudioSource bounceSfx;

    private void Start()
    {
        bounceSfx = GetComponent<AudioSource>();
    }

    private void Update()
    {
        float delta = Input.GetAxis(inputAxisName) * Time.deltaTime;
        yPosition = Mathf.Clamp(yPosition + delta, -1, 1);
        transform.position = new Vector3(
            transform.position.x, yPosition * positionMultiplier, transform.position.z);
    }

    private void OnTriggerEnter(Collider other)
    {
        bounceSfx.Play();
    }
}
```

This class handles input, movement, and audio all at once. It is short today, but every new feature — jumping, dashing, damage — is another reason for this file to change.

The fix is straightforward: split the responsibilities into focused components and let the `Player` act as a thin coordinator.

```csharp
[RequireComponent(typeof(PlayerAudio), typeof(PlayerInput), typeof(PlayerMovement))]
public class Player : MonoBehaviour
{
    [SerializeField] private PlayerAudio playerAudio;
    [SerializeField] private PlayerInput playerInput;
    [SerializeField] private PlayerMovement playerMovement;
}

public class PlayerAudio : MonoBehaviour { /* play sound effects */ }
public class PlayerInput : MonoBehaviour { /* read and translate input */ }
public class PlayerMovement : MonoBehaviour { /* move the player */ }
```

In the e-book's sample project, the player is broken into `PlayerInput`, `PlayerMovement`, `PlayerAudio`, and `PlayerFX`. Each piece can be debugged, replaced, or reused by other objects without disturbing the rest.

**The practical test:** how many reasons does this class have to change? Input device changed? Movement tweak? Audio added? Each one should point you to a different file.

**Balance it with common sense.** SRP does not mean "one method per class." The e-book mentions that many teams treat 200–300 lines as a warning sign, not a hard limit. If creating five tiny classes makes the code harder to follow, you have probably gone too far.

### O — Open/Closed Principle (OCP)

*Software should be open for extension but closed for modification.*

This is the principle behind polymorphism. If adding a new weapon, enemy, or shape forces you to edit the same `switch` statement or calculator class, every new feature carries the risk of breaking old behavior.

The classic example from the e-book: a class that calculates the area of rectangles and circles.

```csharp
// Before: every new shape means editing this class.
public class AreaCalculator
{
    public float GetRectangleArea(Rectangle rectangle)
        => rectangle.width * rectangle.height;

    public float GetCircleArea(Circle circle)
        => circle.radius * circle.radius * Mathf.PI;
}
```

Now add a triangle, a pentagon, or twenty new shapes. The class balloons, and each addition touches code that already works.

Instead, define an abstraction and let each shape calculate its own area:

```csharp
public abstract class Shape
{
    public abstract float CalculateArea();
}

public class Rectangle : Shape
{
    public float width;
    public float height;

    public override float CalculateArea() => width * height;
}

public class Circle : Shape
{
    public float radius;

    public override float CalculateArea() => radius * radius * Mathf.PI;
}

public class AreaCalculator
{
    public float GetArea(Shape shape) => shape.CalculateArea();
}
```

You can now add any new `Shape` by writing a new class. `AreaCalculator` never changes. Its `GetArea(Shape)` method is closed for modification and open for extension.

The sample project applies the same idea to gameplay with an abstract `AreaOfEffect` class. Effects like `CircleEffect`, `HexagonalEffect`, `RectangleEffect`, and `TriangularEffect` each implement `CalculateArea()` and their own visuals. The `EffectTrigger` interacts with `AreaOfEffect` without knowing which concrete effect it is.

**How patterns help:** OCP is the principle behind several patterns in this guide — Strategy, State, Factory, and Observer all let you add behavior without editing existing code.

### L — Liskov Substitution Principle (LSP)

*Derived classes must be usable anywhere their base class is expected.*

This is the principle people nod at and then break with inheritance the next day. The e-book has a great example with vehicles.

Imagine a base `Vehicle` class with `GoForward()`, `Reverse()`, `TurnLeft()`, and `TurnRight()`. A `Navigator` class takes a `Vehicle` and steers it through a route. That works fine with `Car` and `Truck`. Now add a `Train`. A train runs on rails — it cannot turn left or right off the track. If `Train` inherits from `Vehicle`, the `Navigator` will try to steer it and the code either throws an exception or quietly does nothing.

If a subclass has to throw `NotImplementedException`, leave a method empty, or check whether it is really a `Train` before calling inherited methods, you have broken LSP.

The fix is to stop forcing an "is a" hierarchy and model capabilities instead:

```csharp
public interface IDrivable
{
    void GoForward();
    void Reverse();
}

public interface ITurnable
{
    void TurnLeft();
    void TurnRight();
}

public class RoadVehicle : IDrivable, ITurnable
{
    public void GoForward() { /* ... */ }
    public void Reverse() { /* ... */ }
    public void TurnLeft() { /* ... */ }
    public void TurnRight() { /* ... */ }
}

public class RailVehicle : IDrivable
{
    public void GoForward() { /* ... */ }
    public void Reverse() { /* ... */ }
}

public class Car : RoadVehicle { }
public class Train : RailVehicle { }
```

Now `Car` and `Train` no longer share a base class just because both are vehicles. `RailVehicle` never promises capabilities it cannot deliver.

The e-book calls this the **circle–ellipse problem**: not every real-world "is a" relationship should become an inheritance relationship. Software design should drive your class hierarchy, not real-world intuition.

In the sample project, LSP shows up through power-ups. An abstract `PowerUp` defines `ApplyEffect`, and `InvulnerabilityPowerUp`, `HealthBoost`, and `SpeedBoost` override it. Any code holding a `PowerUp` can call `ApplyEffect` and get correct behavior, no matter which power-up it is.

**Rules of thumb:**
- Favor composition over inheritance.
- Keep base classes focused on genuinely shared behavior.
- If a subclass refuses to honor the base class contract, redesign the hierarchy.

### I — Interface Segregation Principle (ISP)

*No client should be forced to depend on methods it does not use.*

Imagine a strategy game where every unit implements one big interface:

```csharp
public interface IUnitStats
{
    float Health { get; set; }
    void TakeDamage();
    void Die();
    float MoveSpeed { get; set; }
    void GoForward();
    void Reverse();
    void TurnLeft();
    void TurnRight();
    int Strength { get; set; }
    int Dexterity { get; set; }
    int Endurance { get; set; }
}
```

Now you want a breakable crate or an exploding barrel. The barrel has health and can explode, but it has no business implementing `MoveSpeed`, `TurnLeft()`, or `Dexterity`. A fat interface forces it to stub out methods nobody will ever call.

Split the interface into focused contracts:

```csharp
public interface IMovable
{
    float MoveSpeed { get; set; }
    float Acceleration { get; set; }
    void GoForward();
    void Reverse();
    void TurnLeft();
    void TurnRight();
}

public interface IDamageable
{
    float Health { get; set; }
    int Defense { get; set; }
    void TakeDamage();
    void RestoreHealth();
    void Die();
}

public interface IExplodable
{
    float Mass { get; set; }
    float ExplosiveForce { get; set; }
    float FuseDelay { get; set; }
    void Explode();
}
```

Now each object composes only the capabilities it needs:

```csharp
public class ExplodingBarrel : MonoBehaviour, IDamageable, IExplodable
{
    // health, damage, and explosion logic only
}

public class EnemyUnit : MonoBehaviour, IDamageable, IMovable, IUnitStats
{
    // health, movement, and unit stats
}
```

The e-book's sample project uses small interfaces like `IEffectTrigger`, `IDamageable`, and `IExplodable`. A projectile can trigger an effect or damage a target without knowing anything about the target's concrete class.

**Unity gotcha — interfaces and the Inspector.** Unity's serializer does not serialize interface-type fields, even with `[SerializeField]`. If you want to wire an implementation in the Inspector, serialize a concrete `MonoBehaviour` or `ScriptableObject` reference and check/cast at runtime:

```csharp
public interface IInteractable
{
    void Interact();
}

public class GameManager : MonoBehaviour
{
    [SerializeField] private MonoBehaviour interactableObject;

    private void Start()
    {
        if (interactableObject is IInteractable interactable)
        {
            interactable.Interact();
        }
    }
}
```

This is one reason the e-book emphasizes composition over inheritance: small interfaces plus runtime checks keep systems decoupled.

### D — Dependency Inversion Principle (DIP)

*High-level modules should not depend on low-level modules. Both should depend on abstractions.*

High-level code describes what the game should do. Low-level code describes how. A switch telling a door to open is high-level; the door's animation and collision logic are low-level. If the switch holds a direct reference to `Door`, then a switch can only ever control a door.

Here is the tightly coupled version from the e-book:

```csharp
public class Switch : MonoBehaviour
{
    public Door door;
    public bool isActivated;

    public void Toggle()
    {
        if (isActivated)
        {
            isActivated = false;
            door.Close();
        }
        else
        {
            isActivated = true;
            door.Open();
        }
    }
}
```

What if the same switch should open a trapdoor, turn on a laser, or activate a giant robot? You would have to add methods and branches to `Switch` — breaking OCP too.

Insert an abstraction between the two classes:

```csharp
public interface ISwitchable
{
    bool IsActive { get; }
    void Activate();
    void Deactivate();
}

public class Door : MonoBehaviour, ISwitchable
{
    private bool isActive;
    public bool IsActive => isActive;

    public void Activate()
    {
        isActive = true;
        Debug.Log("The door is open.");
    }

    public void Deactivate()
    {
        isActive = false;
        Debug.Log("The door is closed.");
    }
}

public class Switch : MonoBehaviour
{
    public ISwitchable client;

    public void Toggle()
    {
        if (client.IsActive)
            client.Deactivate();
        else
            client.Activate();
    }
}
```

The dependency now points at `ISwitchable` instead of `Door`. The switch works with any object that implements the contract. In the sample project, both `Door` and `Trap` implement `ISwitchable`, so the same switch logic can control either one.

Again, remember the serialization gotcha: in real Unity code you may serialize a concrete reference and cast it to `ISwitchable`, or wire the interface through a factory, installer, or ScriptableObject.

**The goal:** loose coupling and high cohesion. Each class knows as little as possible about its collaborators, while keeping its own logic together.

### Interfaces vs abstract classes

The e-book notes that both are valid ways to build abstractions in C#. Which one to use depends on what you need:

| Abstract class | Interface |
| --- | --- |
| Can share fields, constants, and implemented methods | Declares a contract (methods, properties, events, indexers) |
| Can use constructors and all access modifiers | No instance fields or constructors; members are public by default |
| Supports static members | Modern C# supports default members and static abstract members, but most everyday contracts stay simple |
| A class can inherit from only one | A class can implement many |

A good rule of thumb: **use an abstract class when related types share core state or logic; use interfaces when you want to add a capability that cuts across unrelated types.** You can combine them — for example, an `NPC` could inherit from a `Robot` base class and implement `ISwitchable`.

### A SOLID reality check

SOLID is a set of guidelines, not a religion. Following it can mean extra interfaces and indirection up front, which pays off when the project and team grow. On a tiny game jam prototype, forcing every class into an abstraction may cost more time than it saves.

The e-book's advice is worth repeating: let the principles work themselves into your code organically, through actual necessity. When in doubt, go back to KISS.

## Design patterns for game development

A design pattern is not a library you install, and it is not an algorithm with a fixed sequence of steps. It is a **blueprint** — a general shape for solving a recurring problem. Two teams can implement the same pattern with very different code.

Most classic patterns trace back to the Gang of Four's 1994 book *Design Patterns: Elements of Reusable Object-Oriented Software*. For game-specific patterns, Robert Nystrom's *Game Programming Patterns* is the other essential read (and it is free online).

### Patterns Unity already gives you

Before writing your own pattern, check whether the engine already has it:

- **Game Loop / Update Method** — Unity's `Update`, `LateUpdate`, and `FixedUpdate` callbacks are the engine's game loop, so you don't have to write the infinite loop yourself.
- **Prototype** — Prefabs, Prefab Variants, and nested Prefabs let you clone and customize template objects without defining a separate spawning class for every variant.
- **Component** — Unity's entire GameObject architecture is the Component pattern: small behaviors composed into a single entity.
- **Object Pool** — `UnityEngine.Pool.ObjectPool<T>` has been built in since Unity 2021 LTS.
- **Observer** — C# events and UnityEvents are built-in observer implementations.
- **State** — Unity's `Animator` is a state machine integrated into the editor.

Now for the patterns that usually need your own implementation. The rest of this guide covers the 11 from the Unity e-book.

## Creation and lifecycle patterns

### Factory pattern

**Problem:** You need to spawn lots of different things, and the spawn logic should not metastasize into one giant `switch` or `if` chain in the level script.

**Solution:** Give every product a common contract and move construction into dedicated factory objects.

```csharp
public interface IProduct
{
    string ProductName { get; set; }
    void Initialize();
}

public abstract class Factory : MonoBehaviour
{
    public abstract IProduct GetProduct(Vector3 position);
}

public class ProductA : MonoBehaviour, IProduct
{
    [SerializeField] private string productName = "ProductA";
    public string ProductName { get => productName; set => productName = value; }

    public void Initialize()
    {
        gameObject.name = productName;
        var particles = GetComponentInChildren<ParticleSystem>();
        particles?.Stop();
        particles?.Play();
    }
}

public class ConcreteFactoryA : Factory
{
    [SerializeField] private ProductA productPrefab;

    public override IProduct GetProduct(Vector3 position)
    {
        GameObject instance = Instantiate(productPrefab.gameObject, position, Quaternion.identity);
        ProductA product = instance.GetComponent<ProductA>();
        product.Initialize();
        return product;
    }
}
```

The factory knows only that each product can be initialized. `ProductA` plays particles; `ProductB` plays a sound. Adding a new product means adding a class, not editing old factories.

**Good for:** enemy spawners, loot drops, projectile types, pickups, any place with many product variants.

**Watch out for:** extra classes and indirection. If you only have two prefabs and no variation in initialization, a direct `Instantiate` call is fine.

**Useful upgrades from the e-book:**
- Store products or factories in a dictionary keyed by a string ID.
- Apply the pattern to plain C# objects, not just GameObjects and MonoBehaviours.
- Combine it with the object pool: a factory doesn't have to create new instances; it can fetch deactivated ones.

### Object pool

**Problem:** Instantiating and destroying lots of objects (bullets, particles, enemies, hit effects) triggers garbage collection spikes and stutters.

**Solution:** Pre-initialize a collection of objects, disable them, and recycle them instead of allocating and destroying.

A minimal pool uses a stack of pooled objects. The e-book's manual example has an `ObjectPool` and a `PooledObject` component, but Unity now ships `UnityEngine.Pool.ObjectPool<T>`:

```csharp
using UnityEngine.Pool;

public class RevisedGun : MonoBehaviour
{
    [SerializeField] private RevisedProjectile projectilePrefab;
    [SerializeField] private bool collectionCheck = true;
    [SerializeField] private int defaultCapacity = 20;
    [SerializeField] private int maxSize = 100;

    private IObjectPool<RevisedProjectile> objectPool;

    private void Awake()
    {
        objectPool = new ObjectPool<RevisedProjectile>(
            createFunc: CreateProjectile,
            actionOnGet: OnGetFromPool,
            actionOnRelease: OnReleaseToPool,
            actionOnDestroy: OnDestroyPooledObject,
            collectionCheck: collectionCheck,
            defaultCapacity: defaultCapacity,
            maxSize: maxSize);
    }

    private RevisedProjectile CreateProjectile()
    {
        RevisedProjectile instance = Instantiate(projectilePrefab);
        instance.ObjectPool = objectPool;
        return instance;
    }

    private void OnGetFromPool(RevisedProjectile projectile) => projectile.gameObject.SetActive(true);
    private void OnReleaseToPool(RevisedProjectile projectile) => projectile.gameObject.SetActive(false);
    private void OnDestroyPooledObject(RevisedProjectile projectile) => Destroy(projectile.gameObject);
}
```

The pool only instantiates a new object when it is empty. Otherwise it reactivates and returns an existing one. When a projectile finishes, it calls `Release()` and goes back into the pool.

**Good for:** bullet hell shooters, tower-defense enemies, hit effects, any repeated spawn/despawn loop.

**Trade-offs:**
- Reduces GC allocations and framerate hitches, and lets you spread initialization over loading screens.
- Costs memory up front, because unused objects stay allocated.
- Needs careful lifecycle management: returning an already-pooled object twice causes bugs. `collectionCheck: true` catches that in the Editor.
- Pool size matters: too small means allocations anyway; too large wastes memory.

**Improvements from the e-book:** cap the pool with `maxSize`, keep separate pools in a dictionary keyed by prefab, and deactivate objects aggressively (off-screen, hidden by explosions, etc.).

### Singleton pattern

**Problem:** You want exactly one instance of something (a game manager, audio manager, or file manager) and a simple way to reach it.

**Solution:** Expose a single static instance.

```csharp
public class SimpleSingleton : MonoBehaviour
{
    public static SimpleSingleton Instance;

    private void Awake()
    {
        if (Instance == null)
        {
            Instance = this;
        }
        else
        {
            Destroy(gameObject);
        }
    }
}
```

The e-book also covers persistent singletons with lazy creation, and a generic `Singleton<T> : MonoBehaviour where T : Component` so that `GameManager`, `AudioManager`, and `FileManager` can each inherit the behavior and be accessed via `GameManager.Instance`.

**The big caveat:** singletons are controversial for good reasons. The e-book itself says they break SOLID in several ways, and Nystrom's *Game Programming Patterns* takes the stronger position: almost every singleton you think you need is either a global variable in disguise or a "manager" that should not exist at all.

**Pros:** simple, globally accessible, fast, easy to reach from anywhere.

**Cons:**
- Global state hides dependencies.
- Unit tests become harder because tests can interfere through the shared instance.
- Encourages tight coupling between unrelated systems.
- Lazy initialization can cause a hitch at the worst moment, in the middle of gameplay.

**Use sparingly.** If you need one, keep the number of singletons tiny and reserve them for genuinely global, cross-cutting services. Often you can pass a reference in explicitly, use a ScriptableObject event channel, or use a service locator instead. Nystrom's advice: check whether you need the class at all, and consider whether the "manager" is just behavior that belongs on another object.

## Gameplay and behavior patterns

### Command pattern

**Problem:** You want input to be remappable, actions to be recorded and replayed, or moves to be undone/redone. Calling methods directly on the player makes all of that painful.

**Solution:** Turn an action into an object that knows how to `Execute()` and `Undo()` itself.

```csharp
public interface ICommand
{
    void Execute();
    void Undo();
}

public class CommandInvoker
{
    private static readonly Stack<ICommand> undoStack = new Stack<ICommand>();

    public static void ExecuteCommand(ICommand command)
    {
        command.Execute();
        undoStack.Push(command);
    }

    public static void UndoCommand()
    {
        if (undoStack.Count > 0)
        {
            undoStack.Pop().Undo();
        }
    }
}

public class MoveCommand : ICommand
{
    private readonly PlayerMover playerMover;
    private readonly Vector3 movement;

    public MoveCommand(PlayerMover player, Vector3 moveVector)
    {
        playerMover = player;
        movement = moveVector;
    }

    public void Execute() => playerMover.Move(movement);
    public void Undo() => playerMover.Move(-movement);
}
```

The input code never calls `PlayerMover.Move` directly. It creates a `MoveCommand` and passes it to the invoker, which stores it on the undo stack:

```csharp
private void RunPlayerCommand(PlayerMover playerMover, Vector3 movement)
{
    if (playerMover == null) return;

    if (playerMover.IsValidMove(movement))
    {
        ICommand command = new MoveCommand(playerMover, movement);
        CommandInvoker.ExecuteCommand(command);
    }
}
```

The e-book's sample project uses this for undoable movement in a maze. You can extend it in several directions:

- Add a second stack for **redo**.
- Use a **queue** instead of a stack for FIFO playback.
- Use a list with an active index so earlier commands can be undone and later ones redone.
- Limit stack size so undo history does not grow forever.

**Good for:** undo/redo tools, turn-based games that execute planned moves, replays, input remapping, combo systems, cutscene sequences.

**Trade-offs:** one extra class per action and more structure, but it decouples input from gameplay and makes action history a first-class thing.

### State pattern

**Problem:** An object changes behavior based on its internal state — idle, walking, jumping, attacking, stunned — and a growing `switch` or `if` statement becomes a bug farm.

**Solution:** Represent each state as an object with its own lifecycle. The object switches states explicitly.

```csharp
public interface IState
{
    void Enter();
    void Execute();
    void Exit();
}

public class StateMachine
{
    public IState CurrentState { get; private set; }

    public void Initialize(IState startingState)
    {
        CurrentState = startingState;
        startingState.Enter();
    }

    public void TransitionTo(IState nextState)
    {
        CurrentState.Exit();
        CurrentState = nextState;
        nextState.Enter();
    }

    public void Execute() => CurrentState?.Execute();
}

public class IdleState : IState
{
    private readonly PlayerController player;

    public IdleState(PlayerController player) => this.player = player;

    public void Enter() { /* start idle visuals */ }

    public void Execute()
    {
        // Check transition conditions, e.g. via the state machine:
        // if (player.IsMoving) stateMachine.TransitionTo(walkState);
    }

    public void Exit() { /* clean up idle visuals */ }
}
```

The e-book's sample project creates `IdleState`, `WalkState`, and `JumpState`, and even uses a more elaborate version to manage the application's own game states (menu, loading, demo scenes) through a `GameManager`.

**Good for:** player controllers, enemy AI (patrol → chase → attack → flee), game flow and menu states, animation logic.

**Improvements from the e-book:**
- Model a **hierarchy**: a `GroundedState` base can hold shared duck/jump logic for `WalkingState` and `RunningState`.
- Add events on state enter/exit so other systems can react.
- Pair it with the Animator, which already uses states and transitions.

**State vs Strategy:** they look similar, but State is about an object transitioning *itself* between modes as internal conditions change. Strategy is about choosing and swapping a behavior or algorithm from the outside. If states need to know about each other and trigger transitions, reach for State; if you only need interchangeable formulas or abilities, reach for Strategy.

**Trade-off:** if you only have two or three simple states, a small `enum` plus a tidy switch is completely fine. The state pattern earns its overhead when state logic is complex or expected to grow.

### Observer pattern

**Problem:** Something happens in the game — an enemy dies, health changes, a button is clicked — and several unrelated systems need to react, without the event source knowing who they are.

**Solution:** Let a subject publish events and let observers subscribe to them. C# has this built in with events and delegates.

```csharp
using System;
using UnityEngine;

public class Subject : MonoBehaviour
{
    public event Action ThingHappened;

    public void DoThing()
    {
        ThingHappened?.Invoke();
    }
}

public class Observer : MonoBehaviour
{
    [SerializeField] private Subject subjectToObserve;

    private void OnEnable()
    {
        if (subjectToObserve != null)
            subjectToObserve.ThingHappened += OnThingHappened;
    }

    private void OnDisable()
    {
        if (subjectToObserve != null)
            subjectToObserve.ThingHappened -= OnThingHappened;
    }

    private void OnThingHappened()
    {
        Debug.Log("Observer responds");
    }
}
```

The publisher never imports or references the subscribers. Observers only know the subject — and with a central event bus they may not even know that.

**Naming convention from the e-book:**
- Event: `ThingHappened` (or a descriptive past-tense verb like `DoorOpened`, `DamageReceived`).
- Handler: `OnThingHappened` (prefix with `On`).
- Raising method: `DoThing` (or whatever action raises the event).

**Don't forget to unsubscribe!** Subscribe in `OnEnable` and unsubscribe in `OnDisable` or `OnDestroy`. If you destroy an observer while it is still subscribed, invoking the event can produce errors or memory leaks.

**UnityEvents** give you a visual, inspector-friendly version of the same pattern. They are great for designer wiring and fast prototyping, but the e-book notes they can be slower than plain C# events/actions.

**Good for:** achievements, UI updates, audio reactions, score tracking, win/lose conditions, damage numbers.

**Trade-offs:** great decoupling, but event-driven code adds setup complexity, observers still depend on the publisher type (unless you add an event bus), and lots of events in large scenes can have a performance cost.

**Improvements from the e-book:** use an `ObservableCollection<T>` for list changes, pass a unique instance ID with the event to target a specific object, or centralize events in a static `EventManager`. Combining Observer with Command gives you an event queue that can be processed one at a time.

### Strategy pattern

**Problem:** A character needs to switch between interchangeable behaviors — melee vs. ranged attack, different movement modes, different AI routines — without a growing switch statement.

**Solution:** Wrap each behavior in its own class that shares an interface, and let the client hold a reference to whichever strategy it wants to use.

Before, an ability system might look like this:

```csharp
switch (ability)
{
    case Ability.RadarPulse: /* ... */ break;
    case Ability.AirSupport: /* ... */ break;
    case Ability.FirstAid: /* ... */ break;
}
```

Every new ability edits the same method. With Strategy, each ability becomes a `ScriptableObject` asset:

```csharp
public abstract class Ability : ScriptableObject
{
    public string abilityName;
    public abstract void Use(GameObject user);
}

[CreateAssetMenu(fileName = "RadarPulseAbility", menuName = "Abilities/RadarPulse")]
public class RadarPulse : Ability
{
    public override void Use(GameObject user) => Debug.Log("Activating Radar Pulse");
}

[CreateAssetMenu(fileName = "AirSupportAbility", menuName = "Abilities/AirSupport")]
public class AirSupport : Ability
{
    public override void Use(GameObject user) => Debug.Log("Calling in Air Support");
}

public class AbilityRunner : MonoBehaviour
{
    public Ability currentAbility; // swap this at runtime

    private void Update()
    {
        if (Input.GetKeyDown(KeyCode.Space))
            currentAbility.Use(gameObject);
    }
}
```

The runner does not care which ability is assigned. Designers can swap assets in the Inspector, and adding an ability means creating a new asset, not touching existing code.

**Good for:** weapon and ability systems, movement modes, AI behaviors, pathfinding algorithms, difficulty adjustment.

**Trade-offs:** more classes/assets to manage, and strategies need a clean way to communicate with the rest of the game (events help). Keep strategies decoupled, or you lose the benefit.

### Model-View-Presenter (MVP)

**Problem:** UI code and gameplay code get tangled. A health bar script ends up knowing about the player, the damage system, the save system, and five UI widgets — and you can't test it without entering Play mode.

**Solution:** Split the feature into three layers:
- **Model** — stores data and basic operations. No gameplay logic or UI logic.
- **View** — the UI itself (Unity UI or UI Toolkit UXML/USS). It captures input and displays data.
- **Presenter** — the mediator. It listens to the Model, updates the View, and handles View input by calling the Model.

In Unity, an MVP health setup looks like this:

```csharp
public class HealthModel : ScriptableObject
{
    public event Action HealthChanged;
    public int CurrentHealth;
    public int MaxHealth;
    public string LabelName;

    public void Increment(int amount) { /* update + raise HealthChanged */ }
    public void Decrement(int amount) { /* update + raise HealthChanged */ }
    public void Restore() { /* update + raise HealthChanged */ }
}

public class HealthPresenter : MonoBehaviour
{
    [SerializeField] private UIDocument document;
    [SerializeField] private HealthModel healthModel;

    private void OnEnable()
    {
        healthModel.HealthChanged += UpdateUI;
        UpdateUI();
    }

    private void OnDisable()
    {
        healthModel.HealthChanged -= UpdateUI;
    }

    private void UpdateUI()
    {
        // Convert CurrentHealth into bar fill, color, status label, and value text.
    }

    public void ApplyDamage(int damage) => healthModel.Decrement(damage);
    public void RestoreHealth() => healthModel.Restore();
}
```

The `HealthPresenter` holds the UI references and subscribes to the model's `HealthChanged` event. Other gameplay systems call the presenter's `ApplyDamage` or `RestoreHealth` methods rather than reaching directly into the model or the widgets.

**Why MVP is Unity's flavor of MVC:** In classic MVC the Controller handles input and the View watches the Model. Unity developers often use UI frameworks that own their own rendering and input, so a Presenter sits in the middle and translates events in both directions.

**Good for:** larger games with dedicated UI work, features you want to unit test without Play mode, projects where UI and gameplay are developed by different people.

**Trade-offs:** requires planning and more classes up front. Not every tiny script needs a Presenter. The e-book suggests using tests as a guide: if separating Model/View/Presenter makes testing easier, do it; otherwise don't force it.

### Model-View-ViewModel (MVVM)

**Problem:** In MVP, a presenter spends a lot of code shuttling data between the model and the view and converting it — boilerplate that grows with every label and progress bar.

**Solution:** MVVM keeps the same three-layer separation but adds **data binding**. The view binds directly to properties on a view model or model, and the UI updates automatically when data changes.

Unity 6’s UI Toolkit supports runtime data binding. Using the same health example, the `HealthModel` holds `CurrentHealth` and registers converters for turning that integer into a color and a status string:

```csharp
public static class HealthConverters
{
    [InitializeOnLoadMethod] // registers once in the Editor
    public static void RegisterConverters()
    {
        var converter = new ConverterGroup("Int to HealthBar");

        // Example: 0..100 health -> red..green bar color
        converter.AddConverter((ref int value) =>
            new StyleColor(Color.Lerp(Color.red, Color.green, value / 100f)));

        // Example: 0..100 health -> status text
        converter.AddConverter((ref int value) =>
        {
            float ratio = value / 100f;
            return ratio switch
            {
                < 0.33f => "Danger",
                < 0.66f => "Neutral",
                _ => "Good"
            };
        });

        ConverterGroups.RegisterConverterGroup(converter);
    }
}
```

Then bindings can be configured in UI Builder or in code from a `HealthViewModel`:

```csharp
var binding = new DataBinding
{
    dataSource = healthModel,
    dataSourcePath = new PropertyPath(nameof(HealthModel.CurrentHealth)),
    bindingMode = BindingMode.ToTarget
};

healthBarProgress.SetBinding("style.backgroundColor", binding);
```

Now when `CurrentHealth` changes, UI Toolkit updates the bound element automatically.

**Compare MVP and MVVM in one line each:**
- **MVP:** Presenter subscribes to Model events and manually calls `UpdateUI()`.
- **MVVM:** Model exposes bindable properties; ViewModel sets up bindings; the UI syncs itself.

**Good for:** data-heavy interfaces — health bars, inventories, shop screens, settings menus, HUDs — especially when you want less glue code and fewer stale-UI bugs.

**Trade-offs:** setting up data sources, paths, binding modes, and converters is extra work up front, and runtime binding is best suited to larger UIs where the boilerplate savings justify it.

## Performance and data patterns

### Flyweight pattern

**Problem:** You have thousands of similar objects (trees in a forest, ships in a fleet, units in a strategy game), and each one holds duplicate copies of the same shared data — stats, names, sprites, icons, configuration.

**Solution:** Separate **intrinsic** (shared, immutable) state from **extrinsic** (unique per-instance) state. Keep shared state once and store a reference in each instance.

```csharp
[CreateAssetMenu]
public class FactionData : ScriptableObject
{
    public string factionName;
    public Sprite factionIcon;
    public int baseHealth;
    public int baseAttack;
    public int baseDefense;
    public int baseMovement;
}

public class UnitInstance : MonoBehaviour
{
    public FactionData factionData;

    // Unique state for this unit instance
    public int health;
    public int attack;
    public int defense;
    public int movement;
    public Vector3 position;

    private void Start()
    {
        health = factionData.baseHealth;
        attack = factionData.baseAttack;
        defense = factionData.baseDefense;
        movement = factionData.baseMovement;
    }
}
```

Every unit of the same faction references the same `FactionData` asset instead of copying its fields. In the sample project, `ShipData` holds shared properties (name, description, speed, attack power, defense), while each `Ship` instance manages its own health.

**Prefabs vs. flyweights:** Prefabs share whole GameObject structures; flyweights let you share *specific data fields* across instances without tying that data to a particular prefab hierarchy. They complement each other — prefabs reuse structure, flyweights reuse data.

**Good for:** crowd simulations, armies, forests, bullets/particles with shared config, weapon skins and cosmetics.

**Trade-offs:** saves memory and keeps shared data consistent, but adds an indirection layer and management overhead. With only a handful of objects, the savings are negligible. If you're pushing tens of thousands of entities, also look at Unity's DOTS/ECS and Data Locality.

### Dirty flag pattern

**Problem:** You recalculate or update something expensive every frame even though it only changes occasionally — scene sectors, pathfinding, physics, mesh updates, procedural terrain, UI layouts.

**Solution:** Track whether the state actually changed. Only do the expensive work when a "dirty" flag says it is needed.

The sample project uses dirty flags to load and unload sectors of a large world based on player proximity:

```csharp
public class Sector : MonoBehaviour
{
    [Tooltip("Minimum distance to load")]
    public float loadRadius;

    public bool IsLoaded { get; private set; }
    public bool IsDirty { get; private set; }

    public void MarkDirty() => IsDirty = true;
    public void Clean() => IsDirty = false;

    public bool IsPlayerClose(Vector3 playerPosition)
        => Vector3.Distance(playerPosition, transform.position) <= loadRadius;

    public void LoadContent()   { IsLoaded = true;  /* load content */ }
    public void UnloadContent() { IsLoaded = false; /* unload content */ }
}

public class GameSectors : MonoBehaviour
{
    [SerializeField] private Player player;
    [SerializeField] private Sector[] sectors;

    private void Update()
    {
        foreach (Sector sector in sectors)
        {
            bool isPlayerClose = sector.IsPlayerClose(player.transform.position);

            if (isPlayerClose != sector.IsLoaded)
                sector.MarkDirty();

            if (sector.IsDirty)
            {
                if (isPlayerClose)
                    sector.LoadContent();
                else
                    sector.UnloadContent();

                sector.Clean();
            }
        }
    }
}
```

The expensive scene load/unload only runs when the player crosses a sector boundary. The rest of the time, the loop sees `IsDirty == false` and does nothing.

**Good for:** pathfinding recalculation, physics or mesh updates, procedural terrain, complex transform hierarchies, UI layout invalidation.

**Trade-offs:** avoids unnecessary work, but can introduce coupling between the code setting the flag and the code acting on it. Updates are deferred until marked, so state can briefly appear stale. Also know the difference: a *dirty flag* is a high-level design pattern for skipping updates; a *dirty bit* is a low-level memory-management indicator.

## Quick pattern cheat sheet

| Pattern | Type | Problem it solves | Main caution |
| --- | --- | --- | --- |
| **Factory** | Creational | Spawning varied products without giant switch statements | Extra classes; overkill for few products |
| **Object Pool** | Optimization | GC spikes from frequent instantiate/destroy | Memory stays allocated; careful return handling |
| **Singleton** | Creational | Single globally accessible instance | Global state, tight coupling, hard to test |
| **Command** | Behavioral | Undo/redo, replay, input remapping | One class per action; added structure |
| **State** | Behavioral | Changing behavior based on internal state | Overkill for a few trivial states |
| **Observer** | Behavioral | One event notifying many unrelated listeners | Unsubscribe; event overhead; still depends on subject |
| **Strategy** | Behavioral | Swapping algorithms/behaviors at runtime | More assets/classes; keep strategies decoupled |
| **MVP** | Architectural | Separating UI from game logic and data | Up-front planning; not everything fits |
| **MVVM** | Architectural | UI sync without presenter boilerplate | Binding setup overhead; best for larger UIs |
| **Flyweight** | Structural | Shared data duplicated across many instances | Benefit only with enough instances |
| **Dirty Flag** | Optimization | Skipping expensive recalculation until needed | Deferred updates can look stale; coupling |

## Patterns beyond the e-book

The Unity e-book also lists other patterns worth exploring once you're comfortable with the core set:

- **Adapter** — wraps one interface so unrelated classes can work together.
- **Double Buffer** — keeps two data buffers, letting you simulate one while displaying the other (great for cellular automata or procedural simulation).
- **Interpreter / Bytecode** — a small data-driven instruction format for modding or designer-authored behavior.
- **Subclass Sandbox** — lets derived classes mix and match protected primitive methods from a base class.
- **Type Object** — represents variants as data assets (ScriptableObjects) instead of a subclass per variant.
- **Data Locality** — stores data in cache-friendly layouts (structs, arrays, ECS/DOTS).
- **Spatial Partitioning** — organizes objects by location (grids, quadtrees, octrees) for faster queries.
- **Decorator** — adds behavior to an object without changing its base class.
- **Facade** — provides a simple unified interface over a complex subsystem.
- **Template Method** — defines an algorithm skeleton in a base class and lets subclasses fill in steps.
- **Composite** — treats groups and individual objects through the same interface (useful for scene graphs and UI trees).

From Robert Nystrom's *Game Programming Patterns*, also worth reading: **Game Loop**, **Update Method**, **Event Queue**, **Service Locator**, **Component**, and **Prototype**. Several of these are already what Unity gives you under the hood.

## How to choose (and when not to)

Don't start with a pattern. Start with the pain.

| If you feel this pain… | Reach for |
| --- | --- |
| A `switch` over types keeps growing | State, Strategy, or Factory |
| Player movement is spread across input, animation, and audio code | Single Responsibility + components |
| Changing one class breaks something unrelated | Liskov Substitution, Dependency Inversion |
| Forced to implement unused methods | Interface Segregation |
| A shooting effect stutters every few seconds | Object Pool (profile first) |
| Undo/redo or replay is needed | Command |
| A UI element shows stale data | Observer, MVP, or MVVM |
| Thousands of objects duplicate the same data | Flyweight |
| Expensive calculations run every frame unnecessarily | Dirty Flag |

A few habits that keep patterns healthy:

1. **Profile before optimizing.** The Unity Profiler and Memory Profiler will tell you whether object pooling or flyweight is actually worth it.
2. **Start with the simplest thing that works.** Refactor toward a pattern when the pain appears, not before.
3. **Name the pattern in code and comments.** It helps teammates understand the structure.
4. **Keep trade-offs visible.** Every pattern adds classes, indirection, or lifecycle rules. Make sure the benefit is larger than that cost for *your* game.

## Final thoughts

Design patterns and SOLID are not about writing more impressive code. They are about writing code that still makes sense when the design changes, the team grows, and the frame budget shrinks.

The Unity e-book's conclusion says it well: recognizing when and how to apply patterns helps you tackle your next game challenge, but don't get lost forcing a pattern to fit. Not using a pattern is just as important as using one. SOLID keeps your classes focused and loosely coupled; patterns give names and shapes to the solutions you'll need again and again. Keep the rest simple, and spend the saved energy on making the game fun.

---

*Sources and further reading*

1. **Unity Technologies — [Level up your code with design patterns and SOLID](https://unity.com/resources/design-patterns-solid-ebook)** (Unity 6 preview edition, 2024), by Wilmer Lin with contributions from Thomas Krogh-Jacobsen, Peter Andreasen, and Scott Bilas. Free e-book; the primary source for this post.
2. **Unity Blog — [Level up your code with game programming patterns](https://blog.unity.com/games/level-up-your-code-with-game-programming-patterns)** (Thomas Krogh-Jacobsen, 2022). Overview of the first edition and Unity's built-in patterns.
3. **Unity Technologies — [Game programming patterns demo project](https://github.com/Unity-Technologies/game-programming-patterns-demo)**. The sample project referenced throughout the e-book.
4. **Robert Nystrom — [Game Programming Patterns](https://gameprogrammingpatterns.com/)** (free online edition). Especially the chapters on [Object Pool](https://gameprogrammingpatterns.com/object-pool.html) and [Singleton](https://gameprogrammingpatterns.com/singleton.html).
5. **Erich Gamma, Richard Helm, Ralph Johnson, and John Vlissides — *Design Patterns: Elements of Reusable Object-Oriented Software*** (1994). The Gang of Four book.
6. **Robert C. Martin — [Design Principles and Design Patterns](https://staff.cs.utu.fi/~jounsmed/doos_06/material/DesignPrinciplesAndDesignPatterns.pdf)** (2000). The original paper that assembled the SOLID principles.
7. **Refactoring.Guru — [The Catalog of Design Patterns](https://refactoring.guru/design-patterns/catalog)** and *Dive Into Design Patterns*. Clear explanations, UML diagrams, and C# examples of classic patterns.
8. **Alistair Doulin — [SOLID Principles for Game Developers](https://www.gamedeveloper.com/programming/solid-principles-for-game-developers)** (Game Developer, 2011). A game-specific take on SOLID.
9. **Microsoft Learn — [Interfaces — define behavior for multiple types (C#)](https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/types/interfaces)**. Reference for interfaces vs. abstract classes and modern C# interface features.
10. **Unity Manual — [Best practice guides](https://docs.unity3d.com/6000.0/Documentation/Manual/best-practice-guides.html)**. The hub for Unity's performance, SOLID, and architecture guidance.
