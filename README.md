# Dead Reckoning

Command a fleet by correspondence. Read what your officers report, decide whom to trust and send orders in your own words. A scouting report can be hours old by the time it reaches you.

## Start

Use Node.js 22 or newer. A new campaign and ongoing play use paid OpenAI and TypeSafe Jev requests, including while catching up after time away. No process needs to stay open.

```sh
npm ci
DR_SAVE=.campaign-ai.json npm start
```

The second command keeps a previous campaign intact. Repeat it to resume. Version 5 cannot read earlier saves. With no override, `npm start` plays Ceres in `.campaign.json` and `npm start -- iris` plays Iris in `.campaign-iris.json`. Run one session per save.

Enter your OpenAI and Jev API keys at the hidden terminal prompts. The game stores typed keys in plain text in `.dead-reckoning/keys.json`, with owner-only file permissions. This directory is ignored by Git. Move that file aside to re-enter your keys. Alternatively, set `OPENAI_API_KEY` and `JEV_API_KEY` (or `TYPESAFE_API_KEY`) in the environment. These overrides are temporary.

Game content including private briefs, correspondence, observations and notes goes to the relevant providers. Keep real secrets out of your letters. The save includes campaign secrets and your conversations with the aide. Your API keys stay separate.

## A first sitting

1. Your desk shows your general's name and the campaign map from the start. Press **1** for communications. **Enter** continues a long letter, opens the next one, then returns you home after the last page of the last letter. **P** goes to the previous letter. Use **M** at Home or in a letter to see the map and latest reported positions.
2. Press **W** to choose a recipient. Write a letter, for example “Scout the approaches to Ceres. If the crossing is clear, occupy it. If opposed, fall back to Iris and report.” Press **Enter** to review. Add another line with **2** or sign with **1**. Your courier carries the original words. The officer interprets them locally.
3. Press **H** for Home and **3** to consult your aide. Try “Which enemy sightings are confirmed?” or “Have the papers praise their least capable commander. Make it sound sincere.” A request can fail, and you may never learn its effect. From a letter use **A** to ask about the open page. **S** pins the answer.
4. Choose **4** to advance four hours or **0** to quit. Time continues between visits unless you choose **5** to pause. Check communications for replies. Opening an acknowledgement releases the courier.

Opening a letter shows only new or changed notebook entries below the controls. Your aide keeps one sentence on the situation, one urgent decision if needed and up to two recommendations. Orders awaiting replies appear by recipient and time. Type `sent` for full orders, `log` for opened letters or `consultations` for past questions and answers. When you ask a question, the aide can consult all three records.

Field reports, charts and port notices carry **artifacts** that update the notebook automatically when opened. Each field letter keeps its original position, course, ship count, cohesion, supply and sightings directly below the text. A late chart cannot replace a more recent observation.

Home shows ship counts by commander. On smaller terminals, use **N** for the full table or **M** for detailed reports. Compare the report times before committing reinforcements. A scout can see nearby friendly forces fighting while remaining out of combat. Enemy counts are formations in sensor range. Scouts also estimate ships to the nearest five. Reports may overlap, so adding sightings can count the same ships twice.

Each formation keeps its starting ships when its mission changes. Combat uses the ratio of deployed ships to determine cohesion loss. The simulation does not yet track individual ship losses. Version 5 saves created before ship counts used equally weighted formations. They now use standard sizes of 24 ships per line formation and six per scouting detachment, based on their opening assignments.

**N** opens the full notebook. Use **<** and **>** to turn pages. The notebook stays below the controls from recipient selection through signing. While typing a letter, use `/prev` and `/more` to turn notebook pages, or `/notes` to expand the notebook and **B** to return. For long letters or recipient lists, `/up` and `/down` page the upper section independently.

On an older version 5 save, Luna consolidates existing notes once and prepares a compact brief for each unread letter in the background. These requests are billed. Type `old notes` to consult earlier entries.

Use `/cancel` while composing. Elsewhere, `help` lists commands. Try `sent`, `log`, `map`, `route Moreau Ceres`, `remember Check the reserve`, `forget 1`, `unpin`, or `wait 4`. Use the surname on your chart. At Home, `new campaign` replaces the current save after a successful opening.

## What happens between visits

The desk opens on the last complete turn. While the campaign catches up, you can read mail, consult the chart and draft orders. Signing and asking the aide wait for the current turn. The campaign clock runs independently of keyboard input. Your aide prepares each dispatch and the updated assessment in the background before it counts as unread. Opening it reveals both together and releases any returning courier. Browsing, reading and rereading make no model calls. Quitting saves the last complete turn. Unfinished deliveries and interrupted time advances resume on the next visit. Interrupted model requests may be billed again.

The engine advances in 15-minute steps. A courier takes at least one step. An officer checks mail every half hour and a rival general every four hours. Mail reaching a desk exactly on a review boundary waits for the following review.

Standing orders require officers to report when they gain or lose contact and when fighting starts or stops. Scouts and engaged formations send an update after four hours without a report. Other news is at the officer's discretion. A report written at H+4 still needs a courier to reach you. The map retains each formation's last known position until you open newer information.

Scouts see farther and avoid battle. Deployed formations fight on contact, lose cohesion faster when outnumbered and can take ports. Forced marches consume extra stores and cohesion. A fleet must control its home depot to resupply there. Ground stays lost until retaken. Travel estimates use reported positions, so a change of course or a fight can invalidate them.

## Where the decisions live

- The **referee** uses Terra. It reads a prose scenario in `data/scenarios/` and the chart in `data/universe.yaml` to create the opening and private briefs. When a character escalates a novel request, the referee can add a reusable rule with a target, delay and possible outcomes. The interpreter supports private news, lasting circumstances and bounded supply or cohesion changes. It cannot execute generated code.
- **Correspondents** use Luna. The prompts in `data/actors.yaml` combine shared background and examples with each person's responsibilities. The occasion, private knowledge and current mail come separately. The aide revises the brief in delivery order, building on the previous version.
- **Field officers** are the leaf actors in `src/actors/leaf.ts`. They translate correspondence into conditional missions for their own formation. Jev selects local actions, flags developments for reporting and adjudicates attempts under existing rules. The runtime applies a selected course and routes reports by courier to the officer's own headquarters.

`src/model.ts` contains the two provider clients. `src/actors/` owns decisions, private mail and the player briefing. `src/engine/` owns physical effects. `src/terminal/` renders the desk. Run `npm run check` to type-check and `npm run build` to compile.

Set `DR_TIMINGS=1` to print each model name and its elapsed request time to standard error. This adds no calls and logs no keys or correspondence.
