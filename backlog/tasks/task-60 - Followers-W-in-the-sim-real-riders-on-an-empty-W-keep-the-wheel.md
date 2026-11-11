---
id: TASK-60
title: "Followers' W′ in the sim: real riders on an empty W′ keep the wheel"
status: Done
assignee: []
created_date: '2026-11-11 06:00'
updated_date: '2026-11-11 11:30'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-58
  - TASK-59
type: feature
ordinal: 60000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-58 found that real riders with an empty Skiba W′ still keep the wheel in a move (0.83 with the attacker at the move's end), while the sim's lose it (0.33–0.46). Every physics fit so far makes up for this with a negative W′ slope. Find out why on training races. Is the real W′ (CP and W′ from bests) understated? Does the draft in a move cost less than the engine charges? Is it TASK-42's climb debt? Or does the engine's W′ balance itself drain or recover wrongly? Fix it in the engine. Then retry TASK-58's weaker fight for the wheel (letGo 1.25 with the physics fit, V3c in tmp/t58/code.patch) on top, gated on crits and on the front block's membership 1 km out.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Holding the wheel by W′ left, real vs sim, with the cause found on training races
- [x] #2 Fix with TASK-49 block/move rows, TASK-57 comeback rows, TASK-38 rows, Innsbruckring 4 Nov per rider; then V3c retried on top
- [x] #3 Gated on the 2,785 held races (TASK-46) by checkpoint and type × finish, courseBench, 307 bench, TASK-52's third sample; lands only if not worse and no type significantly worse; else removed and written up in doc-6
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Base re-checked: the dev bundle with no options reproduces TASK-57's sit-up run (t57/big/SU) on 28 races, every field but the timing.

One W′ reading for real and sim (Skiba on per-second power, the sim's scouted CP / W′, unclamped; 2,000 training races, opponents in the launch group):
- Real riders are with the attacker at the move's end 0.79–0.84 at every W′.
- The head's riders: 0.41 (below 0) / 0.53 (0–0.25) up to 0.84 (full).
- Read with the engine's own balance, the head's empty riders hold 0.21 / 0.35. The jump is taken from W′ with no watts, and TASK-42's debt adds to it.

Cause: the cost of holding the wheel.
- Real holders ride at 1.04 × CP, at 0.79 of the attacker's watts, and lose −0.06 W′ over the move.
- The head's holders ride at 1.34 × CP, at 0.97 of the attacker's watts, and lose −0.20 W′.
- The draft accounts for most of it (TASK-53's 0.70 reproduces 0.80).
- The rest is the moves' power. Real moves average 1.31 × the sim's CP, the sim's 1.38 (6.5 % harder at every length). TYPICAL's attackPower is applied to W3's 1.065-scaled CP.
- The remainder is who is empty. In the sim, empty riders are the weak ones (0.91 of the attacker's W/kg; real 0.97).
- Not the cause: CP / W′ understated (race bests 0.82–0.92 of the model; Skiba min median −0.03), Morton's ceiling, or the engine's balance itself (it is Skiba's).

Gated on the 2,785 held races:
- AS (moves on the scouted CP): −0.0004 *, no type worse; courseBench −0.0003, 307 +0.0004, c3 +0.0006, none significant. But front-block membership is +0.004 * (block 3.53 → 3.79).
- F1 (AS + the draft 0.70): −0.0010 *, but crits +0.0021 *, mountain/uphill +0.0017 *, block 4.83, membership +0.036 *.
- V3R (F1 + letGo 1.25 + the physics fit refitted; its W′ slope is still −2.98): ties, crits +0.0029 *.
- F1 + letGo 1: ties, crits +0.0031 *. Move table 0.0382, the best yet.

Nothing landed; code removed (scratch t60/code.patch). Doc-6 'TASK-60'.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Not landed; no engine change.

Real riders on an empty W′ keep the wheel because holding it costs them about CP: 1.04 × CP, 0.79 of the attacker's watts, almost no W′ spent. The sim charged 1.34 × CP for two reasons. Its followers have no draft behind the attacker. Its moves are 6.5 % too hard, because TYPICAL's attackPower is applied to W3's scaled CP. CP and W′ from bests are not understated. Morton's ceiling doesn't bind, and the engine's balance is Skiba's. The engine's reading (the jump taken from W′, the climb debt) and the sim's empty riders being the weak ones make up the rest.

Fixing the cost makes moves real but keeps the field together:
- The draft + moves on the scouted CP: −0.0010 * on the 2,785, but crits and mountain/uphill worse (*) and the block 1 km out 4.8 riders.
- V3c retried on top: ties, crits +0.0029 *.
- Moves on the scouted CP alone: −0.0004 *, no type worse, but front-block membership +0.004 *.

Next: TASK-61 (climbs by ability) first, then re-gate attackScouted and the draft with letGo 1 on top. Details in doc-6 "TASK-60".
<!-- SECTION:FINAL_SUMMARY:END -->
