# Dead Reckoning

- Give the player the decisions of a Napoleonic general commanding a space campaign. Favor the experience of command over scientific realism.
- Information is central. Separate reality from each headquarters' knowledge. Orders and reports take time, and faster-than-light communication requires a vessel.
- Command by intent. Independent officers act on local knowledge and standing orders. Make logistics, timing, deception and concentration of force matter.
- Support brief visits every 4–5 hours and uninterrupted sleep. Provide depth for longer sessions without rewarding constant attention.
- Keep the first game focused. Use typed TypeScript simulation and player-facing data independent of the terminal interface so a web UI can reuse them later.
- Consult IDEAS.md only when thinking through the game design or expanding it. Skip it for routine implementation and maintenance. TODO.md tracks the first deliverables.

## Code conventions

- Keep decisions, standing instructions, report wording and advice in `src/actors/`. The engine handles physical effects and transports opaque messages. The terminal renders the player's briefing.
- Keep geography in `data/universe.yaml` and campaign-specific actors and opening conditions in `data/scenarios/`.
- Use descriptive names, discriminated unions for messages, one property per line in object literals and simple control flow. Add a purpose comment to each source file and function.
