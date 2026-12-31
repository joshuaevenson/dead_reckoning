# Dead Reckoning — campaign design notebook

**What do I believe the enemy is trying to do, and where must my corps be when I find out?**

At breakfast, you detach III Corps to cover a junction. At lunch a dispatch puts the enemy's main body on the other flank. At dinner you notice the times. No formation could have traveled between the two sightings that quickly. Where is the second army, and how long ago did your orders reach III Corps?

Design for that moment of recognition. A player should be able to think through the campaign away from the keyboard. These are design directions and experiments. See TODO.md for the first playable scope.

## Translate the general's problems into space

For every new system ask what decision a period commander would recognize. Invent the science where it helps.

| Campaign element | Space equivalent | Decision |
| --- | --- | --- |
| Army and headquarters | Expeditionary fleet and physical flagship | Accompany the decisive attack or coordinate distant wings from the center? |
| Corps and marshal | Self-sufficient battlegroup under an admiral | Who can fight independently until help arrives? |
| Infantry | Line ships that hold a position | How wide a front can they sustain? |
| Artillery | Heavy batteries, slow to deploy | Where will concentrated fire matter in six hours? |
| Light cavalry | Scouts and screening squadrons | Find their main body or conceal ours? |
| Pursuit cavalry | Fast strike vessels | Chase a broken enemy or preserve a screen? |
| Guard | An elite, fresh reserve | When is a real crisis worth the last uncommitted corps? |
| Roads and columns | Engineered transit corridors with limited capacity | Share a fast road, take parallel routes, or cut across open space? |
| Rivers, bridges and passes | Gravity wells, safe crossings and junctions | Defend a crossing or turn the position at a cost in time? |
| Fortresses | Orbital strongpoints, depots and shipyards | Invest, assault or bypass and risk the supply line? |
| Hills, woods and fog | Planetary occlusion, debris and sensor interference | What could approach unseen? |
| Couriers and dispatch bags | Finite FTL packet vessels carrying bundled orders and reports | Spend a courier now, wait for the next report, or send a duplicate? |
| Forced march | Emergency burn with stragglers, wear and tired crews | Arrive exhausted today or ready tomorrow? |
| Magazine and wagon train | Forward depot and vulnerable convoys | How far can we advance while maintaining a way back? |
| Deserters, local officials and travelers | Port officials releasing part of a commercial register | What did this source actually have access to? |
| Quartermaster returns and wagon traffic | Fuel remaining and tanker runs | Could the reported traffic sustain a main attack? |
| A column marching past twice | Repeated passages through the same station | How many distinct ships account for those passages? |
| Dust on a road | Drive wake from moving ships | A large force or a smaller column under forced march? |
| Foraging | Requisition from settlements with finite stocks | Disperse to sustain the army or assemble to fight? |

Allow **both open-space interceptions and planetary battles**. A route improves speed. A fleet can leave it. Building a new corridor takes a long time. Systems naturally draw battles because planets supply cover, objectives and fuel. A fleet protecting a convoy can be caught between them. Contact follows from converging tracks, detection and intent.

The referee establishes the situation. People choose their own plans. A government's mandate can constrain a commander without revealing the other side's priorities. Even an admiral must depend on records, messengers and witnesses. A deception changes something an observer could discover. The observer decides what that means.

## A starting theater

```text
                     Pallas
                    /      \
                Ceres      Juno
                   \        /
                    Junction
                   /   |    \
              I Corps  II   III Corps
                       |
                  HQ / Reserve
                       |
                  Vesta depot
```

March divided, fight united. Separate columns move and resupply efficiently, scout more ground and threaten multiple approaches. Concentration creates local superiority but exposes other routes. A good plan puts columns within supporting distance. An excellent feint makes the enemy misjudge that distance.

## Intelligence is the game

Keep N + 2 maps for N enemies. The simulation owns reality. Each headquarters, including the player's, maintains its own picture. Subordinates have local knowledge. Even the location of a friendly corps may be an extrapolation from a stale march order.

- Preserve observation, transmission and receipt times, source, location, estimated strength and limitations. Reports can arrive out of order. Later receipt need not mean newer intelligence.
- Show last sightings and plausible regions of travel informed by speed, elapsed time and roads. Distinguish evidence, estimates and player annotations. Let the player inspect how a conclusion was reached.
- Experiment with light-speed local signals, occlusion and distance. Faster-than-light news requires a vessel. Moving HQ changes delivery time and risk. Consider relay posts, interception, missing acknowledgements and obsolete orders.
- Generate uncertainty through what scouts could observe. A screen, terrain, fatigue or an inexperienced observer might hide transports or confuse two columns. Avoid arbitrary lies.
- Give enemies the same constraints. Try false drive signatures, a visible depot, a deliberately exposed flank, a concealed reserve or a withdrawal designed to provoke pursuit. Can the player manipulate what another headquarters believes?

> **Reconnaissance dispatch 184 · observed 08:42 · received 11:17**
> Fifteen to twenty-five capital ships left Ceres by the western approach. Heavy signatures among them. Could not distinguish transports before their screen drove us off. — Captain Mercer

Intelligence suspects a main body. The quartermaster doubts that route can support it. Operations argues for covering the junction either way. Each advisor should cite evidence and teach a line of reasoning. Leave room for the player to disagree.

## People carry out plans

Treat every person as an actor. A post has an inbox, local knowledge and a limited set of actions. A human or model can occupy that post. Keep messages as TypeScript discriminated unions. Let the chain of command emerge from who writes to whom. Intelligence officers interpret observations and pass on their conclusions. Only the officer responsible for a physical asset translates intent into engine commands for that asset.

Mail can arrive while an officer is off duty. At each scheduled review, read the accumulated batch together and skip the decision if there is nothing new. A scout's warning and a correction might both be waiting when the general opens the dispatch bag. Preserve the times of observation, delivery and review. Movement, combat and standing instructions continue between reviews.

Longer term, let players join an existing empire alongside humans and AI officers. A player could begin with one scouting squadron, earn a corps and eventually take command of a campaign. Promotion changes the reports they receive, their responsibilities and the people they can direct. The same simulation keeps running.

Issue intent quickly, then add detail if desired. A short order might say “Voss, secure Ceres.” A full order sets purpose, route, timing, acceptable risk, contingencies, discretion and expiry.

> Cover the army's left until relieved. Reach Ceres by evening, scout toward Pallas and avoid decisive battle. If pressed by superior force, delay and retire on Juno. Keep the road home open.

Give each admiral goals, judgment, experience, initiative and temperament. Voss might defend brilliantly but miss a pursuit. Moreau might seize an opening and outrun supply. Reveal character through conduct. Keep a personal notebook on officers alongside their dispatches and past decisions.

Orders may be misunderstood, overtaken by events or deliberately ignored. Reconstruct why from what the recipient knew then. Give standing instructions for support, pursuit limits, reporting, supply margins and withdrawal. For urgent matters outside those orders, let a council act by agreement within delegated authority, record dissent and explain its choice on return. Routine decisions can wait hours.

Explore a player-supplied AI API key for fresh personalities, opponent plans, conflicting advice, dispatch prose and interpretation of free-form orders. Give each participant only its own knowledge, memory and goals. Validate proposed actions in the simulation. Preserve observations separately from narration, record decisions for replay, and keep keys out of saves and logs. Keep a local fallback for offline play and testing.

## Fighting and sustaining a campaign

Contact → deployment → engagement → escalation → crisis → withdrawal → pursuit. Each takes time. Reinforcements arrive piecemeal. A reserve sent after the first report may arrive just in time or miss the battle entirely.

A largely intact fleet can break. Track cohesion, exhaustion, morale, ammunition, formation integrity, command disruption and viable escape routes. Most defeated forces withdraw and regroup. Encirclement and pursuit turn reverses into disasters.

The player picks depots, routes and priorities. The quartermaster manages individual convoys and estimates how long a proposed advance can last. Fuel, ammunition, provisions and repairs constrain operations. Cutting a road can win a campaign without taking a planet.

Government sets objectives. For example, secure Vesta's yards within fourteen days, block reinforcements to the north and preserve capital ships. Weigh time, losses, enemy capability and final position. Winning every engagement can still lose the campaign. Consider negotiated ends.

## A campaign that fits around work

Start with these real-time targets and tune by playing.

| Activity | Duration |
| --- | --- |
| Local signals | 5–30 min |
| Nearby / distant dispatch | 30–90 min / 2–5 h |
| Reconnaissance | 3–8 h |
| Nearby move / major movement | 4–8 h / 12–24 h |
| Major battle / recovery | 12–24 h / 12–36 h |
| Offensive / campaign | 2–4 days / 1–3 weeks |

At breakfast review overnight developments and set intent. At lunch spend five minutes checking assumptions. At dinner redirect a reserve. In the evening spend as long as desired studying the campaign. Plans should carry for 8–12 hours or longer. Sleep, meetings and choosing to leave orders unchanged are normal. No alarms, attendance bonuses or compulsory upkeep. Try overnight pause, accelerated solo play and scheduled multiplayer dispatch windows.

The first screen is a return briefing with elapsed time, significant developments, outstanding orders, decisions that can wait and the likely endurance of the current plan. Start with a terminal plotting table and dispatch log. Eventually offer a web command table with intelligence overlays, route and reinforcement estimates, alternative plans, officer notes, organization, logistics and historical replay. Preserve what was knowable at each decision. Reveal the full reconstruction after the campaign.
