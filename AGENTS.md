# Dead Reckoning

Give the player the decisions of a Napoleonic general commanding a space campaign. Make scouting, deception, logistics and concentration of force matter. Orders and reports take time. Faster-than-light communication requires a vessel. Design for visits 4–5 hours apart and uninterrupted sleep.

The original game and its instructions are archived in `v1/`. Keep new work outside that directory.

## UI decisions

Always ask the user before adding or changing UI. Let the user define what appears and where it goes. Keep the interface simple.

## Follow Unity ECS

**Match Unity's Entity Component System (ECS) in behavior and terminology unless a concrete requirement demands a departure.** Check the corresponding Unity Entities documentation when designing an API. Explain the requirement and the smallest necessary difference before introducing a custom pattern.

- A `World` owns its entities and systems. Give each `Entity` a unique identity independent of its display name. Preserve references across campaign saves.
- A `Component` defines data fields, defaults and constraints. Compose entities from components. Keep simulation behavior in systems.
- A `Prefab` defines a reusable entity configuration. Use prefab variants for inherited defaults and overrides. Use `Instantiate` to create one or many independent instances.
- A `System` can implement multiple rules. Use `OnCreate`, `OnUpdate` and `OnDestroy` for its lifecycle. Use system groups and explicit ordering for update dependencies.
- Query entities inside systems. A system can run several queries and process interactions between entities. Declare component access as `ReadOnly` or `ReadWrite` in each query. Default to `ReadOnly` and enforce the declared access.

## Runtime schema and execution

The schema and behavior are campaign data. The System AI can inspect and extend component definitions, prefabs and systems in Luau during play. Adding a game concept should require no TypeScript deployment.

Run generated Luau in a sandbox. The trusted host validates definitions, enforces permissions and resource limits, and controls access to the world. Generated systems cannot grant themselves authority or modify host code.

## Actors and accountability

- Separate world state from each actor's knowledge. Humans and AI officers act on local observations, standing orders and delivered messages. The System AI adjudicates the world. Individual actors make their own decisions.
- Distinguish actors from models. Terra handles judgment, Jev handles bounded choices and scores, and Luna expresses decisions already made in prose.
- Record each consequential decision as a structured artifact with the actor, relevant orders, evidence, interpretation, chosen action and explanation. Link it to the resulting events. Surface deviations automatically when headquarters learns of them. Preserve fog of war and courier delays.
- Render facts, identities and timestamps directly from the player's known state. Keep the same desk and map across activities. Change only the active document and available actions.
