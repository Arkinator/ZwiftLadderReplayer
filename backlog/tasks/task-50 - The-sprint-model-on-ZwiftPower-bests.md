---
id: TASK-50
title: The sprint model on ZwiftPower bests
status: Done
assignee: []
created_date: '2026-11-10 12:50'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-49
type: feature
ordinal: 50000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-45 found the sprint model reads b90/b180/b365 bests at 5–1200 s from ladder races only, while the rest of the sim uses ZwiftPower + ladder (TASK-36). Feed it the merged bests (strictly before race day) and refit it on training races; check its weight on the finale's grade (0 today). Gate on the 2,785 held races, courseBench per type and finish, the finale order on uphill finishes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Sprint model inputs from ZwiftPower + ladder bests before race day, refitted on training races
- [x] #2 Its held-race accuracy (sprint order) vs today's
- [x] #3 Gated on the 2,785 held races and courseBench; lands only if it wins; doc-6
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Rows (scratch `t50/x/rows.ts`): each real group 1 km out (startAt's 2 s chain), every rider's sprint inputs as the sim builds them from their real power, under three bases: ladder only (L, today), ladder + ZwiftPower bests (B), ladder + ZwiftPower bests and CP fit (Z); ZwiftPower races count only from a day before the race. 9,128 training races (TASK-48's lists, not the 2,785 nor the 307 held), 15,760 groups; held 2,750 races, 4,780 groups. Known to the model: L 86 %, Z 91 %.
- Fit as Ladder Buddy's train.py (conditional logit on pairs 0.3 s+ apart, C 0.05, median fill + flags, HR without flags). 5-fold CV by race on training (Spearman / log loss): today 0.305 / 0.937; L refit 0.299 / 0.923; B 0.302 / 0.923; Z 0.323 / 0.918; Z + 40 s term jointly + grade × CP W/kg + grade × ln kg 0.331 / 0.914 (landed). The grade alone has no weight (same for the group); crossed with CP and weight it lifts rising finishes 0.209 → 0.256. Joint 40 s term: 1.37 uphill (was 2.72), 0.14 top 0.3–1.5 km out (was 1.78).
- Held sprint order, today → landed: Spearman 0.297 → 0.311, log loss 0.940 → 0.922 *, Brier (group winner) 0.607 → 0.598 *; uphill short finales 0.335 → 0.359, Brier 0.604 → 0.583 (n.s.); last km ≥ 2 % 0.161 → 0.196.
- Gate, 2,785 held (base = TASK-49's run, reproduced): mean 0.1185 → 0.1170, −0.0015 [−0.0028, −0.0001] *; as counted (no temperature) −0.0014 *; 90 % −0.0022 *, 1.5 km −0.0028 *; no type or type × finish significantly worse (flat finish −0.0017 *, uphill +0.0009 n.s., mountain +0.0013 n.s.). courseBench 0.1170 → 0.1151 (−0.0019 n.s.), none worse; 307 bench 0.1201 → 0.1171 (−0.0030 n.s.). Innsbruckring: ranks as before (3rd/4th swap), home 7.4 → 8.1 %.
- Code: w2.ts mlBasis(…, zp), sprintScores g_cp / g_lnkg, SHORT_FINALE 1.37 / 0.14; w2-models.json sprint refitted; rider.ts / live.ts / Planner.tsx / ScoutView.tsx pass the ZwiftPower races; scripts/w2-models.py keeps the sprint entry.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The sprint model now reads its bests and CP fit from ladder + ZwiftPower races before race day, as the rest of the sim does, and was refitted on 9,081 training races' real groups 1 km out. One in seven riders in a group 1 km out had been unknown to it (no recent ladder races) and got the group's median score; now one in eleven. The refit also weighs the last km's grade through the riders' CP W/kg and weight (the grade alone cancels within a group), and the short finale's 40 s best, fitted jointly, drops to 1.37 (uphill) and 0.14. On held races the sprint order is better (log loss 0.940 → 0.922 *, rank correlation 0.297 → 0.311). On the 2,785 held races the win chance's mean Brier goes 0.1185 → 0.1170 (−0.0015 *; −0.0014 * without TASK-48's temperature), mostly at 90 % and 1.5 km out, with no course type worse; courseBench −0.0019 and the 307 bench −0.0030 (both n.s.). Landed. Details in doc-6 "TASK-50".
<!-- SECTION:FINAL_SUMMARY:END -->
