# Dead Reckoning

A slow, single-player campaign for the terminal. Your flagship is at Vesta. I Corps is already marching on Ceres. You have two more corps and a reserve. Can you hold the crossing for **18 uninterrupted hours** before Titan does? If neither side succeeds in 72 hours, the campaign ends in a draw.

## Play

Use Node.js 22 or newer. From the project directory run

```sh
npm ci
npm start
```

The game saves after each command to `.campaign.json`. Run one session per save. You can quit, close the laptop and come back with `npm start`. The campaign catches up in 15-minute steps on startup and before each command. Press Enter to refresh an open terminal. No server or API key is required.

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
- `help` lists commands. `new campaign` replaces the current save, including notes. For separate campaigns set a different path, for example `DR_SAVE=practice.json npm start`.

## Reading the situation

A packet to a distant corps can take hours each way. Three order packets are available. You can retask a corps once HQ reviews its reply. Reports travel separately on contact, status changes or every four hours.

Officers and headquarters open their mail every 30 simulated minutes. An arrival exactly on a review boundary waits for the next review. Until then, a corps continues its previous mission. Use `log` to compare observation, delivery and review times. The local general considers each batch of new staff reports every six hours. You can consult your own staff at any time.

Combat stops the march. Local superiority wears down enemy cohesion faster, so reinforcements matter. Scouts see farther and retreat when pressed. Corps break off at low cohesion or 10 remaining stores, then refit at home. I Corps holds longer under pressure. A normal march or a deployed formation costs one store per hour, fighting costs 1.5 and a forced march costs two. Staggering arrivals can keep the junction supplied longer.

## Development

`npm test` compiles the TypeScript and runs simulation and terminal tests. The first scenario is deterministic so different decisions can be compared. The enemy uses a local rule-based staff. Headquarters and roads are fixed for this prototype.

- `src/game.ts` advances the campaign. `src/theater.ts` handles geometry and routes.
- `src/actors.ts` handles inbox timing and translates orders at the corps level. Either HQ can use a human or rule-based controller. The terminal currently plays blue.
- `src/model.ts` defines the simulation and the limited briefing consumed by the UI and opposing staff.
- `src/session.ts` handles elapsed time. Only `src/terminal.ts` uses the filesystem or terminal.
