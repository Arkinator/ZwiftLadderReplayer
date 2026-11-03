---
id: TASK-22
title: 'Replay: effort battery (Bst) behind a switch, default stays W′'
status: In Progress
assignee: []
created_date: '2026-11-03 13:37'
labels:
  - battery
  - replay
dependencies: []
references:
  - src/kernel/model/battery.ts
  - src/kernel/model/battery-constants.ts
  - src/kernel/model/wbal.ts
  - src/features/replay/Card.tsx
  - src/features/replay/Replay.tsx
  - test/battery.test.ts
ordinal: 22000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Port of the Ladder HUD repo's effort battery "Bst" (zwiftLadderBuddy docs/experiments.md, "A battery that reaches 0 at a blow-up (battery2…)", step 4; constants and equations in the battery2 job's B-scouted.json "transfer"). B's fast tank (drain above 1.009 × CP, refill 6.14 × Skiba's rate, B's soft-min display term) on the scouted CP × 1.108 and W′ × 1.149: an effort battery that drains with the work above CP, refills fast (half back in about 26 s), reads high (full about 30 % of the time) and is not a drop or blow-up prediction.

**Opt-in for now.** Bst is exploratory, not pre-registered (held v the HUD's W′bal: AUC 60 s +0.099 [+0.050, +0.146], drop30 rows +0.079, false empties −0.107, climb pairs a tie). The pre-registered fit (B-scouted, a ~1 kJ tank) was degenerate and is not ported. The default display stays Skiba's W′ balance until the user decides or a confirmatory run passes: setBatteryOptions({ display: 'effort' }) in src/kernel/model/battery.ts turns Bst on.

Display only: the planner and simulator (src/kernel/plan/*) keep their own W′ model; the correction, analysis tables (W′ low point), scouting heat curves and zone thresholds keep Skiba's W′ balance.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Bst ported with population constants only (no rider data in dist/)
- [ ] #2 Replay Card battery cells, trend, info and tooltip, and the standings / phone battery use the shown battery; W′ text unchanged when the switch is off
- [ ] #3 Parity with the HUD's Python (fitB.two_tank) on synthetic vectors, hand-computed unit tests, npm test and tsc pass
- [ ] #4 Default stays Skiba W′ until the user decides or a pre-registered confirmatory run passes
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Scouted CP / W′: fitted on the earlier races only (profile + ZwiftPower, 90 days), without this race and without the raise, as the HUD's race.json; riders without a history fit fall back to the fit with this race (Energy.battery.scoutedFrom). Python index mapping: Wattson sample i = HUD f[i + 1]. Vectors: test/battery/bst-vectors.json, made by battery/wattson_vectors.py in the HUD job folder. On replay-gist-e92c29 (8 riders) the shown battery median goes 64 % → 99 %, under 10 % 3.4 % → 0.2 %, reversals/min 1.17 → 1.23; on 417494 (10 riders) 59 % → 96 %, 2.3 % → 0 %, 2.99 → 2.89.
<!-- SECTION:NOTES:END -->
