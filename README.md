# Dead Reckoning

A slow, single-player campaign for the terminal. Your flagship is at Vesta. I Corps is already marching on Ceres. You have two more corps and a reserve. The Titan Fleet wants the same crossing. If it falls, rally your corps and decide when to take it back.

## Play

Use Node.js 22 or newer. From the project directory run

```sh
npm ci
npm start
```

### At your desk

Start with **1 · Communications**. Three sealed letters await you. The fleet admiral gives you your orders, the chart officer encloses a map and opening positions, and Colonel Arden, your chief of staff, offers counsel. Press **Enter** for the next letter, **P** for the previous one or **H** for Home. Each time you open a letter, your aide updates the notebook beneath the controls on every screen. Opening the chart again shows the original dispositions.

1. From a letter choose **A · Ask aide**. From Home choose **3 · Ask your aide**. Try “When could Moreau reach Ceres?” Press **S** to pin the answer to your desk or **B** to return to the letter. A pinned answer stays as written until replaced or removed with `unpin`.
2. Choose **2 · Write a letter** at Home, or **W** while reading the chart or the staff letter. Type “Moreau, secure Ceres.” Alternatively press Enter to choose an officer and mission from a list.
3. Check your aide's interpretation and timing. Choose **1** to sign and send, or **0** to discard the draft. The courier carries your original words and the confirmed order. Type `sent` at your desk to reread your letters.
4. Choose **4 · Advance 4h** or come back later. Communications opens at the first unread letter. Your aide keeps estimates separate from confirmations until you read the replies.

**H** returns to your desk and discards any unfinished draft. **0 · Save & quit** leaves the clock running. Choose **5 · Pause** before quitting to freeze the campaign. Resume with the same launch command. The game saves after each input and catches up in 15-minute steps. Run one session per save.

### Your aide

Tell your aide `Remember to keep Renard in reserve` or type `remember Watch the southern approach` at your desk. Your aide numbers each personal note. Type `forget 1` to remove only note 1. Personal notes, pinned answers and officer notes persist alongside estimates and field news. New reports can revise the estimates without erasing your instructions.

The game works offline. Local rules answer common questions about objectives, officers, timing, supplies and sightings. For dictation, give a single named officer one mission to secure or scout a port, or to return home. Conditional orders are outside the current simulation.

For free-form conversation and interpretation of letters, set `DR_AI_URL` to a full Chat Completions endpoint, `DR_AI_MODEL` to its model name and, if needed, `DR_AI_KEY` in your shell. Restart the game. Questions send the selected letter, desk records, recent outgoing orders and recent conversation to that endpoint. Dictation sends your letter, the officer list and port names. Use a provider you trust with that information. Reading, automatic note-taking and guided orders stay local. The key and chat history stay out of saves. Signed letters and answers you pin are saved.

### Campaigns

| Command | Campaign | Save |
| --- | --- | --- |
| `npm start` | The Ceres crossing | `.campaign.json` |
| `npm start -- iris` | The Iris relief | `.campaign-iris.json` |

Iris uses the same geography. A Corps starts on Iris with limited stores. Decide when to send B Corps from Vesta to relieve it. If the Eastern Patrol takes Iris, you can still counterattack.

### Typed commands

You can also type commands directly from HQ. For a separate practice session, run `DR_SAVE=.campaign-practice.json npm start` and try these commands one at a time.

```text
pause
mail
next
next
h
map
order II secure Ceres
order III scout Pallas
wait 4
mail
h
log 5
route R Ceres
wait 4
brief
```

Now compare the observation and arrival times. Are the scouts and I Corps describing the same force? If you send the reserve, can it arrive before the line breaks? Try `order R secure Ceres` or add `forced` to trade stores and cohesion for speed. Only corps with secure orders can hold the junction.

- `wait 4` advances four simulated hours even while paused. `resume` restarts wall time. `quit` saves and exits.
- `note I Held until relieved` records an observation about Voss. `log 12` reads the last twelve dispatches. The map labels only confirmed port fixes. Your aide tracks last reported positions in transit. The chart, log and notes reflect only opened letters.
- `order I return` disengages and heads home. `order II secure Juno direct` skips intermediate ports. Fast corridors reward indirect routes. Try comparing `route R Ceres` with `route R Ceres direct`.
- `staff` shows fleet condition, notes and advice. `help` lists commands. `new campaign` replaces the current save, including notes.

## Reading the situation

The war continues as ports change hands. A corps ordered to **Secure** a port takes possession when it arrives and no enemy fighting corps can oppose it there. Scouts and passing ships cannot take a port. The local guard keeps it when you leave, but cannot resist an occupying corps on its own. A defeated fleet must send troops back to recover lost ground. Losing your home depot also cuts off its resupply.

Port Command sends word of each transfer by courier to the occupying and displaced fleets. Your aide records it when you open the letter. The time on the dispatch matters. The port can change hands again while the courier is still on the way.

Officers write from their position at the time of observation. The secretary estimates remaining time from that report and your orders. An arrival stays unconfirmed until you hear back. Reinforcement estimates include a courier and the officer's next review. Try `route II Ceres` to see the breakdown. Combat, withdrawals and stale reports can upset the timetable.

A packet to a distant corps can take hours each way. You have three order packets at Ceres and two at Iris. You can retask a corps once HQ reviews its reply. Reports travel separately on contact, status changes or every four hours.

Officers and headquarters open their mail every 30 simulated minutes. An arrival exactly on a review boundary waits for the next review. Until then, a corps continues its previous mission. Use `log` to compare observation, delivery and review times. The opposing general considers new reports every six hours at Ceres and every four hours at Iris. You can consult your own staff at any time.

Combat stops the march. Local superiority wears down enemy cohesion faster, so reinforcements matter. Scouts see farther and retreat when pressed. Standing instructions remain active between mail reviews. Corps break off at low cohesion or 10 remaining stores, then refit at home. In the Ceres campaign, I Corps holds longer under pressure. A normal march or a deployed formation costs one store per hour, fighting costs 1.5 and a forced march costs two. Staggering arrivals can keep the junction supplied longer.

## Development

`npm run check` type-checks the project. Use the practice session above to check dispatch timing and save/resume. Both campaigns are deterministic. The YAML system prompts describe each post for future model integration. Officers use local rules. Only the optional desk aide calls a model.

- `data/universe.yaml` defines the shared chart and corridors. Each file in `data/scenarios/` sets an objective and lists the actors. Each headquarters represents a faction. Each leaf controls one formation.
- `src/scenario.ts` validates the YAML and constructs the opening state. Version 4 saves retain their own chart, port control, notebook and actor definitions. For a new game alongside a previous save, use `DR_SAVE=.campaign-ports.json npm start`. If a save is incompatible, the game exits without changing it. Rename the file or set `DR_SAVE` to a new path to start fresh.
- `src/engine/` handles movement, combat, logistics, sensors and courier transit.
- `src/actors/` owns inboxes, standing orders, strategic planning and advice. Only leaf agents translate orders into physical commands.
- `src/simulation.ts` coordinates physical steps, actor schedules and transfers of control. `src/session.ts` handles wall time.
- `src/terminal/` parses commands and renders the human briefing. `src/main.ts` owns Node I/O.
