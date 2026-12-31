# Dead Reckoning

Command a fleet by correspondence. Read what your officers report, decide whom to trust and send orders in your own words. A scouting report can be hours old by the time it reaches you.

## Start

Use Node.js 22 or newer. A new campaign and ongoing play use paid OpenAI and TypeSafe Jev requests, including while catching up after time away. No process needs to stay open.

```sh
npm ci
DR_SAVE=.campaign-intelligence.json npm start
```

The second command starts The Twin Crossings in a separate save. Repeat it to resume. Loading validates the version 5 save before asking for credentials. Older campaigns missing ship counts, staff or intelligence records may be incompatible. The game leaves incompatible files untouched. Use a new `DR_SAVE` path to start fresh. With no override, `npm start` plays Ceres in `.campaign.json` and `npm start -- iris` plays Iris in `.campaign-iris.json`. Run one session per save.

Enter your OpenAI and Jev API keys at the hidden terminal prompts. The game stores typed keys in plain text in `.dead-reckoning/keys.json`, with owner-only file permissions. This directory is ignored by Git. Move that file aside to re-enter your keys. Alternatively, set `OPENAI_API_KEY` and `JEV_API_KEY` (or `TYPESAFE_API_KEY`) in the environment. These overrides are temporary.

Game content including private briefs, correspondence, observations and notes goes to the relevant providers. Keep real secrets out of your letters. The save includes campaign secrets and your conversations with the aide. Your API keys stay separate.

## A first sitting

1. Your desk shows your general's name and the campaign map from the start. Press **1** for communications. **Enter** continues a long letter, opens the next one, then returns you home after the last page of the last letter. **P** goes to the previous letter. Use **M** at Home or in a letter to see the map and latest reported positions.
2. Press **W** to choose a recipient. Write a letter, for example “Scout the approaches to Ceres. If the crossing is clear, occupy it. If opposed, fall back to Iris and report.” Press **Enter** to review. Add another line with **2** or sign with **1**. Your courier carries the original words. The officer interprets them locally.
3. Press **H** for Home and **3** to consult your aide. Try “Which enemy sightings are confirmed?” or “Have the papers praise their least capable commander. Make it sound sincere.” A request can fail, and you may never learn its effect. From a letter use **A** to ask about the open page. **S** pins the answer.
4. Choose **4** to advance four hours or **0** to quit. Time continues between visits unless you choose **5** to pause. Check communications for replies. Opening an acknowledgement releases the courier.

Opening a letter shows only new or changed notebook entries below the controls. Your aide keeps the mission, the situation, one urgent decision if needed and up to two attributed recommendations. The notebook compares a letter to the front with an ordinary or forced march from the depot. Orders awaiting replies appear by recipient and time. Type `sent` for full orders, `log` for opened letters or `consultations` for past questions and answers. When you ask a question, the aide can consult all three records.

Field reports, charts and port notices carry **artifacts** that update the notebook automatically when opened. Each field letter keeps the officer’s unit, mission, position, ship count, cohesion, supply and sightings as reported when it was written. You can also see them in `log` and on the source letter while drafting. Older reports without unit names show the type of command. A late chart cannot replace a more recent observation.

Home shows ship counts by commander. On smaller terminals, use **N** for the full table or **M** for detailed reports. Compare the report times before committing reinforcements. A scout can see nearby friendly forces fighting while remaining out of combat. Enemy counts are formations in sensor range. On a close pass, scouts estimate ships to the nearest five. Distant columns can merge into a single return. A heavy drive wake could be a large force or a smaller one marching hard. Reports may overlap, so adding sightings can count the same ships twice.

An engagement pins the ships in place. The return compares local firepower, lists the ships lost in that engagement and counts enemy losses the observer witnessed. Different reports may describe the same wreck. A formation can be winning locally while the larger battle remains undecided. A broken formation must withdraw to its depot and regain 25% cohesion. Lost ships stay lost.

### Getting help to the front

Couriers fly straight at four times a ship’s corridor speed. Use a letter to change the orders of a commander already at the front. To reinforce that commander, write to the officer whose ships should move. They must receive and review your letter before setting out.

In The Twin Crossings, the northern road leads through Ceres to the transports. The southern road through Dione threatens Vesta itself. Committing both reserves covers both roads but leaves no fresh force at the depot. Waiting for patrols to locate the stronger column can cost you the chance to reinforce at ordinary speed.

Press **M** to compare arrival times. From Vesta, a courier reaches either crossing in three hours. Ships need 12 hours 30 minutes by corridor or 8 hours 30 minutes forced, plus the local order delay. Switching between Ceres and Dione takes 17 hours 15 minutes at ordinary speed after orders arrive. These estimates assume a clear route. Type `route Keller Ceres` or `route Keller Dione forced` for the sequence from a particular officer’s last reported position. Drafting a letter also shows the estimated courier time.

### Reading intelligence

The admiral sends orders. The intelligence officer follows with a separate packet about the opposing commander, prewar estimates, political interests and available commercial circulars. Press **I** to consult the packet, the aide’s current question, dated evidence, sightings and the latest council discussion. While writing, type `/intel`. Press **B** to return to the same page. Only opening a dispatch files its contents.

A record marked H-6 was compiled six hours before the campaign opened. A port official chooses what to publish. A count of passages can include the same ships twice. Fuel levels show what remains in the station, and tanker runs measure loading activity. Compare these independent readings. A blank tells you nothing. Zero tanker runs applies to the stated observation window alone.

### Directing reconnaissance

New Ceres campaigns request two light patrols per fleet. Existing campaigns keep their original officers. Press **W** and choose a scout. Try “Watch the Rhea approach. Warn Moreau if a column heads west. Stay in contact until relieved.” Scouts can extend patrols along adjacent corridors under standing orders. Their returns distinguish estimated ship counts by sector, heading and visible firing. An enemy heading west could turn again before the letter reaches you.

Try “Reach Rhea, check the tanker berths and ask for the port books. Warn Moreau if you find signs of a second column.” A patrol investigating its assigned port can read local tanker records, and a civilian official may release additional information. The inspection travels with the next field return. A close sighting made while the courier is away keeps its original date. A later position report can put the patrol at a different port while **I** still shows its last ship estimate for the earlier sector. Forwarding the same sighting on a chart adds no second witness.

During mobilization, stations issue fuel and record tanker runs of up to twelve ship loads. A commander may load light to reduce the signature at the cost of endurance. Officers at a port can also receive orders to dump station fuel or send their ships through the berths again. Both demonstrations cost four hours of the formation’s supplies. They change the physical evidence. Whether anyone sees it or draws the intended conclusion depends on their own reconnaissance.

### Meeting your advisors

Press **6** at the desk to meet your advisors, even immediately after the opening letters. Jev chooses the most relevant advisor, then decides after each answer whether anyone else can add something. Ask a specific person by name or specialty. Each speaker hears the discussion and can challenge an assumption, offer a different plan or simply agree. The chart officer remains available here and by letter. Press **Q** to put a follow-up question to the room or **W** to write an order yourself.

The council works from your opened correspondence, reported positions, sent orders and each advisor’s own experience. Each speaker uses one paid Luna call. Jev selects speakers using the opened evidence. Each speaker after the first also uses one private Jev call to weigh urgency and priorities before hearing the discussion. Only a follow-up automatically includes the previous minutes. It sends no mail, commits no couriers and issues no orders. Type `minutes` to reread the latest meeting for free. Your aide can refer to it too.

### Dictating orders and taking notes

From Home, a letter, an aide’s answer or a council meeting, press **D**. Type your plan and press Enter. For example, “Take the chief’s advice on Keller. Tell Voss to avoid a general engagement until Moreau arrives.” The aide uses one Luna call and files the proposed letters under **Write**. The count updates while you stay on the same page. You can continue reading and dictating. Your source document stays with each draft.

Press **W** or **2** to open Write. Writing shows how many couriers are free and where the others went. **S** signs and sends all pending drafts together when enough couriers are free. Letters for one officer travel together in draft order. If you have too few couriers, choose which letter to send first. You can send a follow-up before the earlier reply arrives by committing another courier.

Choose a draft number, then **2** to add a line, **3** to rewrite, **B** to keep it for later, **X** to discard, or **1** to sign and send that letter alone. **C** starts a new letter from the list. You can keep a handwritten letter with **B** too. Only signing uses a courier. Unsigned drafts survive a restart.

Type `note Check the road through Iris before committing Keller` to save your own thought without a model call. Your notes and source appear first in the notebook when you write or review a draft. Type `forget 1` to remove the first note.

**N** opens the full notebook. Use **<** and **>** to turn pages. The notebook stays below the controls from recipient selection through signing. While typing a letter, use `/prev` and `/more` to turn notebook pages, or `/notes` to expand the notebook and **B** to return. For long letters or recipient lists, `/up` and `/down` page the upper section independently.

Type `old notes` to consult any archived notebook entries.

Use `/cancel` while composing. Elsewhere, `help` lists commands. Try `sent`, `log`, `map`, `route Moreau Ceres`, `remember Check the reserve`, `forget 1`, `unpin`, or `wait 4`. Use the surname on your chart. At Home, `new campaign` replaces the current save after a successful opening.

## What happens between visits

The desk opens on the last complete turn. While the campaign catches up, you can read mail, consult the chart and draft orders. Signing becomes available when the turn finishes. Asking the aide waits for the current turn. The campaign clock runs independently of keyboard input. Your aide prepares each dispatch and the updated assessment in the background before it counts as unread. Opening it reveals both together and releases any returning courier. Browsing, reading and rereading make no model calls. Quitting saves the last complete turn. Unfinished deliveries and interrupted time advances resume on the next visit. Interrupted model requests may be billed again.

The engine advances in 15-minute steps. A courier takes at least one step. An officer checks mail every half hour and a rival general every four hours. Mail reaching a desk exactly on a review boundary waits for the following review.

Each field officer has one courier for headquarters and one for neighboring officers. Both carry the sender’s dated field return. A warning to a neighbor reaches only that officer. Each is away for a round trip measured at dispatch. Replies to your orders ride back on your courier. While the report courier is away, officers keep observing and making decisions. On its return they compare the latest observation with the last dispatch.

Scouts report contact gained or lost, changes in strength or heading, fighting, and completed sweeps of clear ports. Ordinary travel, closer range and the passage of four hours alone do not warrant a scout report. Two scouts may independently confirm the same contact. Engaged formations still try to report after four hours. The map retains each formation's last known position until you open newer information.

Scouts see farther and avoid battle. Deployed formations fight on contact, lose cohesion faster when outnumbered and can take ports. Forced marches consume extra stores and cohesion. A fleet must control its home depot to resupply there. Ground stays lost until retaken. Travel estimates use reported positions, so a change of course or a fight can invalidate them.

## How the campaign remembers

One JSON file holds the physical world, each post’s papers and private memory, and the couriers in flight. Zod schemas in `src/engine/world.ts`, `src/engine/visibility.ts`, `src/actors/records.ts` and `src/actors/common.ts` define the saved data and its TypeScript types.

`src/actors/knowledge.ts` builds each briefing from the papers available at that post. The original letters preserve the observation, writing and arrival times. Newly reviewed mail records when it was read. The most recent position, ship estimate and each port measurement update independently by observation time. A report about traffic alone leaves the last dated fuel reading intact.

Luna receives a YAML brief. The aide can prepare an arriving letter privately. The council and direct consultations use the papers the general has opened. Advisors keep their own memories, and the meeting records only what they say aloud.

## Where the decisions live

- The **referee** uses Terra. It reads a prose scenario in `data/scenarios/` and the chart in `data/universe.yaml` to establish political constraints, available forces, assembly ports and private background before any commander chooses a plan. When a character escalates a novel request, the referee can add a reusable rule with a target, delay and possible outcomes. The interpreter supports private news, lasting circumstances and bounded supply or cohesion changes. It cannot execute generated code.
- **Commanders** use Luna independently to plan mobilization. Each receives only a private mandate, personal background, the public geography and a roll of their own units. A subordinate gets their individual directive. Named civilian officials use Jev to decide which entries from their own local registers to share. These setup calls are paid.
- **Correspondents** use Luna. The prompts in `data/actors.yaml` combine shared background and examples with each person's responsibilities. The occasion, private knowledge and current mail come separately. The aide revises the brief in delivery order, building on the previous version.
- **Field officers** are the leaf actors in `src/actors/leaf.ts`. They translate correspondence into conditional missions for their own formation. Jev selects local actions, flags developments for reporting and adjudicates attempts under existing rules. The runtime applies a selected course and routes reports to headquarters and direct letters between fellow officers by courier.

`src/model.ts` contains the two provider clients. `src/actors/` owns decisions, private mail and the player briefing. `src/engine/` owns physical effects. `src/terminal/` renders the desk. Run `npm run check` to type-check and `npm run build` to compile.

Set `DR_TIMINGS=1` to print each model name and its elapsed request time to standard error. This adds no calls and logs no keys or correspondence.
