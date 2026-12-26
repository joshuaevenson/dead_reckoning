# Dead Reckoning

A slow, single-player campaign for the terminal. Your flagship is at Vesta. I Corps is already marching on Ceres. You have two more corps and a reserve. Can you hold the crossing for **18 uninterrupted hours** before Titan does? If neither side succeeds in 72 hours, the campaign ends in a draw.

## Play

Use Node.js 22 or newer. From the project directory run

```sh
npm ci
npm start
```

The game saves after each command. Run one session per save. You can quit, close the laptop and come back with the same command. The campaign catches up in 15-minute steps on startup and before each command. Press Enter to refresh an open terminal. No server or API key is required.

| Command | Campaign | Save |
| --- | --- | --- |
| `npm start` | The Ceres crossing | `.campaign.json` |
| `npm start -- iris` | The Iris relief | `.campaign-iris.json` |

Iris uses the same geography. A Corps starts on Iris with limited stores. Decide when to send B Corps from Vesta to relieve it. Hold the port for 12 hours within a 48-hour campaign.

For a short practice session, try these commands one at a time.

```text
pause
map
order II secure Ceres
order III scout Pallas
wait 4
log 5
route R Ceres
wait 4
brief
```

Now compare the observation and arrival times. Are the scouts and I Corps describing the same force? If you send the reserve, can it arrive before the line breaks? Try `order R secure Ceres` or add `forced` to trade stores and cohesion for speed. Only corps with secure orders can hold the junction.

- `wait 4` advances four simulated hours even while paused. `resume` restarts wall time. `quit` saves and exits.
- `note I Held until relieved` records an observation about Voss. `log 12` reads the last twelve dispatches. The map labels only confirmed port fixes. The roster also shows last reported positions in transit.
- `order I return` disengages and heads home. `order II secure Juno direct` skips intermediate ports. Fast corridors reward indirect routes. Try comparing `route R Ceres` with `route R Ceres direct`.
- `help` lists commands. `new campaign` replaces the current save, including notes. For a separate practice run use `DR_SAVE=.campaign-practice.json npm start`.

## Reading the situation

A packet to a distant corps can take hours each way. You have three order packets at Ceres and two at Iris. You can retask a corps once HQ reviews its reply. Reports travel separately on contact, status changes or every four hours.

Officers and headquarters open their mail every 30 simulated minutes. An arrival exactly on a review boundary waits for the next review. Until then, a corps continues its previous mission. Use `log` to compare observation, delivery and review times. The opposing general considers new reports every six hours at Ceres and every four hours at Iris. You can consult your own staff at any time.

Combat stops the march. Local superiority wears down enemy cohesion faster, so reinforcements matter. Scouts see farther and retreat when pressed. Standing instructions remain active between mail reviews. Corps break off at low cohesion or 10 remaining stores, then refit at home. In the Ceres campaign, I Corps holds longer under pressure. A normal march or a deployed formation costs one store per hour, fighting costs 1.5 and a forced march costs two. Staggering arrivals can keep the junction supplied longer.

## Development

`npm run check` type-checks the project. Use the practice session above to check dispatch timing and save/resume. Both campaigns are deterministic. The YAML system prompts describe each post for future model integration. The current controllers use local rules and make no model calls.

- `data/universe.yaml` defines the shared chart and corridors. Each file in `data/scenarios/` sets an objective and lists the actors. Each headquarters represents a faction. Each leaf controls one formation.
- `src/scenario.ts` validates the YAML and constructs the opening state. Saves retain their own chart and actor definitions. If a save is incompatible, the game exits without changing it. Rename the file or set `DR_SAVE` to a new path to start fresh.
- `src/engine/` handles movement, combat, logistics, sensors and courier transit.
- `src/actors/` owns inboxes, standing orders, strategic planning and advice. Only leaf agents translate orders into physical commands.
- `src/simulation.ts` coordinates physical steps, actor schedules and victory. `src/session.ts` handles wall time.
- `src/terminal/` parses commands and renders the human briefing. `src/main.ts` owns Node I/O.
