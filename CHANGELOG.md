## 2026-12-05 — Format core web UI source

Formatted `main.tsx`, `HistoryEditor.tsx`, and `PerformanceHUD.tsx` to make behavior and state changes easier to review. This is whitespace and layout only; no UI styling or workout behavior was intentionally changed. Final regression testing remains deferred.

## 2026-12-05 — Fail-closed recommendation account scoping

Weight recommendations now require an explicit active user ID and return a caution result if the account is missing or any supplied history row belongs to another user. Workout HUD, catch-up, and primary-screen callers pass the account ID; the regression fixture covers a missing account. No workout records or visual design changed. Final test validation remains deferred.

## 2026-12-05 — Conflict-safe offline exercise substitutions

Exercise substitutions now use a server-owned version and compare-and-swap sync. Concurrent device/cloud edits retain both choices for explicit resolution; offline edits remain queued until sync. The web client reduces duplicate full-history reads. Historical workout and set-log data are unchanged.

Production migration `20261205223721_add_versioned_exercise_substitution_sync` adds the version column and authenticated-only sync RPC. Migration replay and web build passed; GitHub Pages deployment completed. Merged as PR #16. iOS TestFlight version 25 was reported complete; cloud processing was not independently verified. Manual device acceptance is deferred to the final testing pass.

# Power Builder web change log

## 2026-11-26 — Weekly completion and catch-up workouts

Track prescribed working sets by week, distinguish future, open, completed and intentionally skipped sets, and select earlier unfinished sets for catch-up without duplicating the original workout identity. Weekly adherence, estimated time, conservative accessory suggestions and completion timestamps are included. Existing account-scoped offline synchronization is extended with backward-compatible database metadata. Device acceptance remains required.

## 2026-11-26 — Carry distance and cross-day recommendations

Farmer Carry prescribes 50 yards per set, defaults to 50 yards in the workout entry, and charts weekly distance and two-hand loaded lb-yards separately from lifting volume. Weight recommendations find earlier workout days and matching substituted movements; existing RPE, last-set and bench protections remain. Historical completed carry distances were normalized for the two existing participants. Release candidate pending production acceptance.

## 2026-11-03 — Exercise weights grouped by body part

Individual exercise weight charts on web and exercise personal records on iOS are organized under their primary body part, with exercises sorted by name and empty groups hidden. Substitutions use the movement actually performed, keeping separate exercise histories intact. Both apps share the classification source. Bench progression and the three summary charts through Average Actual RPE retain their existing layout and calculations. No history or prescribed exercises are changed.


## 2026-11-02 — Five-pound dumbbell progression

Dumbbell recommendations now increase by 5 lb per dumbbell when the previous session qualifies for progression, including chest-supported dumbbell rows and dumbbell substitutions. For example, 40 lb recommends 45 lb and 45 lb recommends 50 lb. Last-set baselines and RPE/completion checks remain in effect; barbell/machine substitutions retain their own increment rules. Logged history is unchanged.


## 2026-11-02 — Machine Seated Calf Raise throughout the block

All scheduled calf raises now default to Machine Seated Calf Raise. The original program slot stays stable and active logs use the existing machine-seated substitution identity, keeping recorded history and recommendations aligned. Seated Calf Raise is a name alias for the same machine exercise. Sets, reps and taper exclusions are preserved. Existing account history was verified already to contain only the six machine-seated calf sets; all ten weekly choices now use this exercise.


Reconstructed from the repository's complete reachable commit history through October 28, 2026. All timestamps below are commit timestamps in America/New_York (EDT, UTC−04:00), not installation or release dates. Implementation and merge commits are listed separately so every recorded change remains traceable. Commit descriptions describe the recorded work; they do not independently establish device installation or live acceptance.

## 2026-11-02 — Match bench progression reference

Bench Progression now matches the supplied reference: charcoal rounded card, current recorded weight, blue Plan line and labeled points, green Actual points, right-side pounds axis, dashed weekly grid, and Plan/Actual legend. Plan is the highest active prescribed bench load each week across heavy/volume bench and readiness/goal singles; Week 10 shows the 225 lb goal. Actual points use completed history only, and future weeks remain empty for Actual. Substitutions stay independent and account-scoped. Planned values are clearly separated from recorded history and are not added to the database.

Validation: visual inspection of the rendered chart; the 155/160/165/170/175/180/185/190/195/225 plan sequence; actual points only for recorded weeks; active substitutions/account isolation; accessible Plan/Actual table; full web build and scoped chart-color theme checks.

## 2026-11-02 — Web bench progression chart

Added Bench Progression to web Progress alongside the three summary charts. It matches mobile: highest completed bench weight per recorded week across heavy bench, volume bench, readiness singles and goal attempts; current recorded value, labeled points and accessible weekly data. No prescribed targets, warm-ups, deleted/incomplete sets, foreign-account data or substitutions contribute. Actual fractional loads retain their precision.

Validation: weekly maximum selection, heavy/volume inclusion, substitution exclusion, fractional recorded loads, latest-week selection, rendered four-chart layout and full web production build.

## 2026-11-02 — Whole-pound estimates and matching web progress charts

Estimated maxes discard their decimal portion without rounding up, including bench goal values, weekly estimates and native PR estimates. Epley calculations use weight × (30 + reps) ÷ 30 before truncation to avoid dropping an exact integer through floating-point rearrangement; recorded singles remain the input to single-rep estimates. Actual logged weights retain their precision.

Web Progress now includes the mobile summary charts: Bench Estimated 1RM, Working Volume and Average Actual RPE. They group completed history by program week, show current recorded values and data labels, and include accessible data tables. Missing weeks have no bar. Account isolation, valid-RPE averaging, per-dumbbell/both-arm volume and warm-up/deletion/incomplete/time-distance exclusions follow the mobile rules. Existing exercise weight charts remain available.

Validation: integer-boundary and truncation tests; matching web/native weekly metric fixtures; corrected-history, missing-data and account isolation cases; rendered three-chart and accessible-table checks; full web build. Native contracts and simulator build run in CI.

## 2026-11-02 — Recommendations use the last working set

Removed session-average weights from recommendations. Every exercise now uses the highest-numbered completed loaded set from its prior matching session as the weight baseline, including bench hold/caution calculations. The prior-session summary shows that set's actual weight, reps and set number. Editing an earlier set or receiving records in a different order does not change the selection. Increase text states the suggested load and actual increase after rounding.

Session completion and maximum valid RPE checks remain in place. Programmed heavy/volume bench progression and the fixed Week 10 taper/test protections remain unchanged. Warm-ups, deleted rows, incomplete rows and other exercise identities do not replace the last completed working set. Saved history is unchanged.

Validation: 140/140/155/175 lb squat produces 180 lb, decreasing final sets, unsorted/edited rows, drafts/deletions/warm-ups, missing/high RPE, incomplete sessions, dumbbell increments, accurate rep summaries and bench-plan protections. Full web build, bundled web/iOS parity and native bridge contracts cover the change.

## 2026-11-02 — Correct machine name to FORGEX WIDE CHEST PRESS

Replaced the Arsenal Strength Reloaded Vertical Chest Press option with FORGEX WIDE CHEST PRESS, including exact requested capitalization. Corrected account history and Week 2 onward selections use the FORGEX identity while Week 1 remains Machine Chest Press. Set values are preserved, and the corrected machine remains independent of the Week 1 machine for progress and recommendations.

Validation: name capitalization, replacement identities, future scope, recommendation isolation, full web build and web/iOS training parity. Native contracts and simulator build run in CI.

## 2026-11-02 — Farmer Carry units and Arsenal chest press

Farmer Carry fields and history identify pounds per hand and distance in meters. Existing carry weights remain unchanged and carries stay excluded from lifting-volume totals. Substitutions use their own unit convention.

Added Arsenal Strength Reloaded Vertical Chest Press as a Machine Chest Press alternative, with a distinct log identity for independent progress and recommendations. Account exercise choices can apply it from Week 2 through the remaining applicable weeks while Week 1 retains Machine Chest Press. Numeric history values are preserved.

Validation: per-hand units, carry-volume exclusion, alternate-machine IDs, Week 1 isolation, future-week scope, recommendation history separation, full web build and web/iOS parity. Native contracts and simulator build run in CI.

## 2026-11-02 — Chest-supported row uses dumbbell load convention

Chest-Supported Row displays as Chest-Supported Dumbbell Row. Its existing log identity and saved weights remain unchanged. Weight fields show pounds per dumbbell; workout/progress volume counts both arms. The original slot and explicit legacy row choices resolve to the same IDs. Machine Row substitutions retain total-weight calculation.

Validation: legacy identity and name tests, 40 lb × 10 × 2 = 800 lb per-set volume, machine replacement exclusion, full web build and web/iOS parity. Native contracts and simulator build run in CI.

## 2026-11-02 — Exercise capitalization and dumbbell load convention

Exercise names consistently capitalize each word. Cable Biceps Curl displays as Cable Bicep Curl while retaining existing cable-biceps-curl log identities; Bird Dog and custom names follow the same capitalization rules.

Dumbbell fields record pounds per dumbbell and reps per arm. Working volume counts both arms as weight × reps × 2; barbell/machine volume stays weight × reps. The multiplier follows the performed replacement exercise, so a barbell replacing a dumbbell movement is not doubled. Workout recaps and progress totals share this calculation. Dumbbell weight charts, PRs and estimates stay per dumbbell. Deleted, incomplete, timed and zero-load sets retain existing exclusions.

Existing saved weights are unchanged: mixed historical totals cannot safely be inferred or halved automatically. Validation includes volume examples, replacement isolation, excluded sets, canonical names and stable curl identity, full web build, and web/iOS training parity. Native contracts and simulator build run in macOS CI.

## 2026-11-02 — Consistent exercise display names

Standardized Machine Seated Calf Raise, Dumbbell Chest Press, Forearm Plank and Trap Bar Deadlift across workout/history/progress display. RKC Plank and legacy floor/flat dumbbell press names display as Forearm Plank and Dumbbell Chest Press. Stable program-slot identities remain in place. Pec Deck Fly uses consistent capitalization. Existing cable-curl substitutions remain intact.

Validation: display-alias regression checks, full web build and generated web/iOS training parity; native contracts and simulator build run in macOS CI.

## 2026-11-02 — Allow history corrections with matching replacement entries

Bulk exercise corrections now reuse an existing replacement set when its weight, reps, RPE and completion exactly match the proposed result. The replacement remains unchanged; the original becomes incomplete so only the replacement counts toward progress. Review and audit notes explain reuse. Different values, deleted targets and overlapping source/target edits remain blocked. Online preflight rechecks current cloud values before saving.

Validation: regression coverage for exact matches, value differences, deleted targets, overlapping edits, unchanged target records, cloud collisions and atomic history transactions; full production build.

## 2026-11-02 — Progress follows recorded history

Removed the ten-week prescribed bench-weight display from Progress. Exercise charts use the same recorded exercise names as History; bench progress is hidden when no qualifying bench history exists. Completion totals exclude deleted records. Progress remains derived from completed, nondeleted working sets rather than a separate database table.

After a successful full cloud-history pull, synchronization removes clean local set copies absent from the server, scoped to the signed-in account. Pending offline edits remain intact; failed or partial history pulls do not prune the cache. No server rows or program prescriptions are deleted.

Validation: production build and regression suite; coverage for corrected/deleted weights, stale-cache removal, failed pulls, account isolation and pending-edit retention.

## 2026-10-31 — Web-only bulk history editor

Added a History tab (`/#history`) for past-workout corrections. Filter by week, training day, exercise text and completion; optionally include warm-ups or unlogged planned sets for a selected week. Edit individual weights/reps/RPE/completion or apply values and exercise corrections to selected visible rows. Drafts persist while switching tabs; before/after review and explicit save apply to all changed rows, including filtered-out drafts.

Numeric edits retain set IDs. Exercise corrections create the corrected exercise's set IDs and retain the source entries as incomplete to prevent double-counting; only the selected workout's exercise choice changes. Existing targets, deleted records, stale local/cloud data and changed exercise choices block the batch. Corrections append audit notes and save atomically in IndexedDB, then use existing sync. Separate server writes can sync progressively; keep the app open until the sync indicator clears. No iOS source or backend schema changes.

Validation: TypeScript, existing regression checks, new bulk-history transaction tests (rollback, stale checks, account isolation, collisions, new entries and offline restart), production/PWA build and theme check.

## 2026-10-30 — Correct web theme cascade

Fixed the production CSS order: the legacy blue stylesheet had been overriding the Performance HUD theme. Base controls, warm-ups, recommendations, selectors, login and password forms now use shared charcoal/orange theme variables. HUD CSS loads after component styles. This corrects the deployed theme rather than relying on cache clearing.

## 2026-10-30 — Web update visibility

Added a Performance HUD v1.1 label and a refresh notice when a newer deployed bundle or service worker is detected. Checks run on return to the app and every five minutes while visible. Refresh waits for an installing worker when possible. Workout storage and pending edits are not cleared. Updated the browser theme-color to charcoal.

## 2026-10-30 — Performance HUD and workout tools

- Charcoal and orange Performance HUD across workout, program, and progress screens; current-set ring and clear load/reps.
- Prior-session comparison by program chronology, not edit time; exercise identities and substitutions stay separate.
- Automatic 90-second rest after successfully saving a newly completed set, with +30 seconds, skip, and device-local deadline restoration.
- Completed-set shortcuts, editing, exercise-note previews, and workout overview with reordering. Swipe up on the set ring or use the overview button.
- Barbell plate calculator with configurable bar weight and unmatched-load indication; calculations do not change recorded set weights.
- Session recap with working sets, loaded repetition volume, earlier-session comparison, and exercise load records.
- Bench goal view separates Epley estimated strength from recorded singles toward 225 lb. Estimates use 1–10 reps; warm-ups and deleted records are excluded.
- Device-supported completion/timer haptics and existing device-save/sync indicators. Exercise order and rest deadlines remain local to each device and account.

Validation: web TypeScript, production/PWA build, existing program/recommendation/substitution/notes checks, new performance calculation tests, and isolated interactive HUD checks. Full browser visual verification could not run because the browser cannot reach the local preview. Native Xcode build and contract checks run in the repository's macOS workflow; see the PR checks for their result. Native installation requires rebuilding the app in Xcode.

## 2026-10-28 — Documentation maintenance

Added this dated, commit-linked history; linked documentation from the README; corrected stale documentation and distinguished historical validation from current implementation status. This documentation-only update changes no application code or database schema.

## 2026-10-28 — Exercise notes, progress values, and movement names

- Added dated, append-only exercise notes for each account/week/day/active exercise. Notes save offline, retry sync using stable UUIDs, and remain independent from set records and other devices' notes. Notes are included in exports.
- Added explicit current recorded values and point/bar labels to native Progress charts; web Progress shows planned and actual bench pounds by week and the current recorded bench load. Current means the latest program week with qualifying completed data, not the most recently edited timestamp. Volume and RPE keep their own units.
- Changed the default Conventional Deadlift slot to Trap-Bar Deadlift, including Week 10. Conventional records retain their original IDs; trap-bar sets use the existing substitution identity. Explicit saved exercise choices still take precedence.
- Standardized Flat Dumbbell Press display names to Dumbbell Chest Press while preserving legacy slot/substitution IDs and prescriptions. Historical records are not merged or renamed.
- Added the shared `exercise_notes` table with owner-only SELECT/INSERT, membership checks, RLS, and no UPDATE/DELETE access. This additive schema change leaves existing set logs and choices untouched. Canonical SQL is in the web repository's `schema/exercise_notes.sql`.
- Validation: web TypeScript, program/recommendation, naming/history and real IndexedDB/mock-HTTP note tests; web production build; generated native program/warm-up parity and 7,514 recommendation scenarios. Database access checks passed using transaction-only fixtures rolled back afterward. Native note contract tests were added but could not be run here because Xcode is unavailable. Browser UI checks and authenticated device-to-device acceptance remain unverified.

## Recorded implementation history

| Committed at (EDT) | Change | Commit |
|---|---|---|
| 2026-10-24, 11:13:20 | Add Powerbuilding PWA: package.json | [9f465e4](https://github.com/blynch6038/powerbuilding-tracker/commit/9f465e46a54ef0d56203e5d464768b54e34d4470) |
| 2026-10-24, 11:13:22 | Add Powerbuilding PWA: index.html | [023f319](https://github.com/blynch6038/powerbuilding-tracker/commit/023f3199923c2e20bc0183800469a898f679ffea) |
| 2026-10-24, 11:13:34 | Add Powerbuilding PWA: vite.config.js | [cc58c4e](https://github.com/blynch6038/powerbuilding-tracker/commit/cc58c4eca3d39659677f03742c2edbf7c455493b) |
| 2026-10-24, 11:13:36 | Add Powerbuilding PWA: public/icon.svg | [8260d8a](https://github.com/blynch6038/powerbuilding-tracker/commit/8260d8a07d68a266b3e9a80d484b51f8579f6048) |
| 2026-10-24, 11:13:38 | Add Powerbuilding PWA: .github/workflows/deploy.yml | [34dcfa0](https://github.com/blynch6038/powerbuilding-tracker/commit/34dcfa01aee40e7a32d3e359c32719e7e798340c) |
| 2026-10-24, 11:13:40 | Add Powerbuilding PWA: src/client.js | [d5d1e91](https://github.com/blynch6038/powerbuilding-tracker/commit/d5d1e91d3cc5f636ac9c2abd48c085dcfb304da0) |
| 2026-10-24, 11:13:43 | Add Powerbuilding PWA: .gitignore | [b50424c](https://github.com/blynch6038/powerbuilding-tracker/commit/b50424cc1d5bca3860080899b3315951c9575070) |
| 2026-10-24, 11:13:45 | Add Powerbuilding PWA: README.md | [bbd4abf](https://github.com/blynch6038/powerbuilding-tracker/commit/bbd4abf4625a0bdfc09dfb8aa00da5d729f1abfc) |
| 2026-10-24, 11:14:37 | Add exercise program constants | [2913008](https://github.com/blynch6038/powerbuilding-tracker/commit/291300890e0fee82d4b767f62ed40a4f679c5e4a) |
| 2026-10-24, 11:14:51 | Add complete exercise day templates | [cb99a7a](https://github.com/blynch6038/powerbuilding-tracker/commit/cb99a7a3b592fa257eaad17ca43c82c280f7756c) |
| 2026-10-24, 11:15:08 | Generate all 50 workouts and bench progression | [62ac920](https://github.com/blynch6038/powerbuilding-tracker/commit/62ac920a74f7c3a46bcaeebad8cec2941611f00c) |
| 2026-10-24, 11:15:36 | Add authentication, offline logging and sync app shell | [f584b09](https://github.com/blynch6038/powerbuilding-tracker/commit/f584b09beb2cf9c876586ee386e7a043315798af) |
| 2026-10-24, 11:16:28 | Complete workout logger and dashboard UI | [e675d6e](https://github.com/blynch6038/powerbuilding-tracker/commit/e675d6ed01c663815e293d67f716ecb4f5ebd571) |
| 2026-10-24, 11:17:33 | Add native-inspired UI foundation | [55d9594](https://github.com/blynch6038/powerbuilding-tracker/commit/55d9594e8b9f98ebb35aa5b714923cb07ec83795) |
| 2026-10-24, 11:17:50 | Style workout logging controls and navigation | [aa05e07](https://github.com/blynch6038/powerbuilding-tracker/commit/aa05e079b2ef40f184f4b98abe301746094dfcd2) |
| 2026-10-24, 11:17:59 | Load additional mobile workout styles | [f3e54e8](https://github.com/blynch6038/powerbuilding-tracker/commit/f3e54e83fb5c01c5e75ebc9f5ffa8ee3db2d83a0) |
| 2026-10-24, 11:18:50 | Correct Week 10 bench taper mapping | [f1afcd5](https://github.com/blynch6038/powerbuilding-tracker/commit/f1afcd571eefe012c38a7ac6164f2a7f11f40a46) |
| 2026-10-24, 11:19:57 | Fix npm dependency availability | [044677d](https://github.com/blynch6038/powerbuilding-tracker/commit/044677d40c79c8d902bcf4210ae99f76a0867924) |
| 2026-10-24, 11:20:57 | Include workout control styles in production build | [14020a6](https://github.com/blynch6038/powerbuilding-tracker/commit/14020a6860bc1b1d3632594ae4931f894df72207) |
| 2026-10-24, 11:25:31 | Upgrade workflow Node.js runtime and supported GitHub actions | [449c5e4](https://github.com/blynch6038/powerbuilding-tracker/commit/449c5e4e367cbb6db661c1d1ff195771a4f642a1) |
| 2026-10-24, 11:30:05 | Add authenticated set and change password form | [85a0a11](https://github.com/blynch6038/powerbuilding-tracker/commit/85a0a11a054d671379268533128805cf9bc7ec0f) |
| 2026-10-24, 11:30:15 | Expose password setup in account settings | [9dfe797](https://github.com/blynch6038/powerbuilding-tracker/commit/9dfe797b2d96e5d92b13e271d665a0533d298297) |
| 2026-10-24, 11:30:29 | Style password setup form for mobile | [54fb1f2](https://github.com/blynch6038/powerbuilding-tracker/commit/54fb1f2b73e45fb0af15cae580fd3b354975d395) |
| 2026-10-24, 11:30:35 | Apply password field styling | [dfdc313](https://github.com/blynch6038/powerbuilding-tracker/commit/dfdc313d17b8a2b8b97eb44cd440f759c6de2b3d) |
| 2026-10-24, 11:33:13 | Allow invited users to set their first password from sign-in screen | [7ea9d84](https://github.com/blynch6038/powerbuilding-tracker/commit/7ea9d840f3b61d30eb0737ffc7afe4607704f7be) |
| 2026-10-24, 11:59:11 | Add editable, persistent warm-up sets for primary exercise each workout | [04a7214](https://github.com/blynch6038/powerbuilding-tracker/commit/04a72144d9c586c444c75abcaf59e4dbcf89a142) |
| 2026-10-24, 11:59:23 | Show warm-up sets before primary working sets on every training day | [9f11206](https://github.com/blynch6038/powerbuilding-tracker/commit/9f112064bdab334b73d998ebdb601fc83eb31d81) |
| 2026-10-24, 12:00:36 | Import exact prescribed warm-ups from all ten tracker weeks | [0cfdce4](https://github.com/blynch6038/powerbuilding-tracker/commit/0cfdce4eaa37deb35b8162c82bdf7e00c27a49e6) |
| 2026-10-24, 12:00:52 | Use exact weekly prescribed warm-ups, not generic ramps | [7d2b15d](https://github.com/blynch6038/powerbuilding-tracker/commit/7d2b15d6e86a57533af51296352f9ec44bea05f6) |
| 2026-10-24, 12:01:03 | Style warm-up rows distinctly from working sets | [f8c05be](https://github.com/blynch6038/powerbuilding-tracker/commit/f8c05befe00db94e2b753f0d716e0af7bce21638) |
| 2026-10-24, 12:01:09 | Include prescribed warm-up set styling | [69bd47f](https://github.com/blynch6038/powerbuilding-tracker/commit/69bd47ff0ae8867b49c7bb5be160091ae9603578) |
| 2026-10-24, 12:40:00 | Display workout Days 1–5 instead of weekdays while preserving saved workout keys | [3f528fc](https://github.com/blynch6038/powerbuilding-tracker/commit/3f528fc0fb215e4c25ba1a8a64a60339632367d8) |
| 2026-10-24, 13:52:57 | TypeScript migration: src/types.ts | [8bb223c](https://github.com/blynch6038/powerbuilding-tracker/commit/8bb223ca76d6c379a2466a521f0d2643c230f935) |
| 2026-10-24, 13:53:00 | TypeScript migration: src/client.ts | [cc9fc45](https://github.com/blynch6038/powerbuilding-tracker/commit/cc9fc45a91c87ce5e96e6f69870587a549a51f23) |
| 2026-10-24, 13:53:49 | TypeScript migration: src/templates.ts | [7a9635c](https://github.com/blynch6038/powerbuilding-tracker/commit/7a9635c0cb5c294cf7f36ad57cdf53252aed222b) |
| 2026-10-24, 13:53:58 | TypeScript migration: src/warmupSchedule.ts | [d794867](https://github.com/blynch6038/powerbuilding-tracker/commit/d7948674c41e4bcc64c1b57a7c8f41b477d65a5c) |
| 2026-10-24, 13:54:00 | TypeScript migration: src/program.ts | [2d98730](https://github.com/blynch6038/powerbuilding-tracker/commit/2d987309bca9ef22b0ab64c1ef49c1ec90762c29) |
| 2026-10-24, 13:54:19 | Migrate component to typed React: src/main.tsx | [feea679](https://github.com/blynch6038/powerbuilding-tracker/commit/feea679919fd778fd349068e97514d3a810df41a) |
| 2026-10-24, 13:54:21 | Migrate component to typed React: src/WarmupRows.tsx | [73c8033](https://github.com/blynch6038/powerbuilding-tracker/commit/73c8033480c7d9709171dee0d589173cbed0dca6) |
| 2026-10-24, 13:54:23 | Migrate component to typed React: src/PasswordPanel.tsx | [a292d9a](https://github.com/blynch6038/powerbuilding-tracker/commit/a292d9aac99fbd2ffda581144b7e8ed39e08e1db) |
| 2026-10-24, 13:54:34 | Enable strict TypeScript checks | [bef3120](https://github.com/blynch6038/powerbuilding-tracker/commit/bef3120dd8ad66d664875e313902fcba739e51d7) |
| 2026-10-24, 13:54:41 | Add strict TypeScript compiler and typed React dependencies | [15bd042](https://github.com/blynch6038/powerbuilding-tracker/commit/15bd042098a32c6faf8c69d2804df6459fb06223) |
| 2026-10-24, 13:55:37 | Resolve strict TypeScript state and form errors | [6e72149](https://github.com/blynch6038/powerbuilding-tracker/commit/6e721496340ccd0442dcd5d1ad31a35b82887ad1) |
| 2026-10-24, 13:56:48 | Switch app entry point to typed React TSX | [4403747](https://github.com/blynch6038/powerbuilding-tracker/commit/4403747a5b8587fc6e05fa0dad3cb00d218d26ce) |
| 2026-10-24, 13:56:57 | Remove legacy JavaScript source after TypeScript migration: src/main.jsx | [cbad343](https://github.com/blynch6038/powerbuilding-tracker/commit/cbad343a66362090c9239219129e2ee4ad5444f0) |
| 2026-10-24, 13:56:59 | Remove legacy JavaScript source after TypeScript migration: src/client.js | [c36ca8e](https://github.com/blynch6038/powerbuilding-tracker/commit/c36ca8ee5961bf8b3a35b9a04be1c95c3f8df7a2) |
| 2026-10-24, 13:57:01 | Remove legacy JavaScript source after TypeScript migration: src/program.js | [ba03c41](https://github.com/blynch6038/powerbuilding-tracker/commit/ba03c41d9c5ccd48f89af5926ccf5dfe5a63f214) |
| 2026-10-24, 13:57:04 | Remove legacy JavaScript source after TypeScript migration: src/templates.js | [6b15de1](https://github.com/blynch6038/powerbuilding-tracker/commit/6b15de1cfeea4dc94527582de5511a3b8ad04293) |
| 2026-10-24, 13:57:06 | Remove legacy JavaScript source after TypeScript migration: src/warmupSchedule.js | [a20ca5f](https://github.com/blynch6038/powerbuilding-tracker/commit/a20ca5f3f7b176ba12b6fec858e54537f84b7f1f) |
| 2026-10-24, 13:57:08 | Remove legacy JavaScript source after TypeScript migration: src/WarmupRows.jsx | [c38806b](https://github.com/blynch6038/powerbuilding-tracker/commit/c38806be63a647d72371fccafa53b3d8ce966063) |
| 2026-10-24, 13:57:10 | Remove legacy JavaScript source after TypeScript migration: src/PasswordPanel.jsx | [1bb190f](https://github.com/blynch6038/powerbuilding-tracker/commit/1bb190f552e9781324eeacd44d17d4e953801e42) |
| 2026-10-24, 13:57:21 | Use TypeScript for Vite and PWA configuration | [cefc383](https://github.com/blynch6038/powerbuilding-tracker/commit/cefc3836cc729b70419292b04b9517b478404b95) |
| 2026-10-24, 13:57:23 | Remove JavaScript Vite configuration | [50f6d6a](https://github.com/blynch6038/powerbuilding-tracker/commit/50f6d6a573f3d1ddfc6f972a82438058f923608d) |
| 2026-10-24, 16:58:43 | Match all 10 weeks exactly to the source workbook including max-test taper | [ad29272](https://github.com/blynch6038/powerbuilding-tracker/commit/ad29272ef64162d3e8989588d0cf3f46a41d2ee0) |
| 2026-10-24, 16:59:14 | Type persistent exercise substitutions | [cdffe89](https://github.com/blynch6038/powerbuilding-tracker/commit/cdffe89ec88e117e41f6d965527d896c4ea34782) |
| 2026-10-24, 16:59:41 | Provide exercise-specific substitution choices | [dd3e3f1](https://github.com/blynch6038/powerbuilding-tracker/commit/dd3e3f1c727ac43b8bcff03adca47436a78eb399) |
| 2026-10-24, 16:59:58 | Persist and sync user exercise substitutions through IndexedDB and Supabase | [e662733](https://github.com/blynch6038/powerbuilding-tracker/commit/e6627339f0c755ca0b055a11ee2c68fc6af3b555) |
| 2026-10-24, 17:00:29 | Correct Week 10 test warm-ups and exact plank repetition prescription | [8428308](https://github.com/blynch6038/powerbuilding-tracker/commit/842830818797cae5e4344542e86b407a3d6e57c9) |
| 2026-10-24, 17:01:01 | Add per-workout substitution dropdown, RPE 1–10 selector, and preserve workout logging | [8d0d94f](https://github.com/blynch6038/powerbuilding-tracker/commit/8d0d94f985595a1d201d6cf98ec2ae0d9a68789e) |
| 2026-10-24, 17:01:26 | Use 1–10 RPE dropdown for prescribed warm-up sets | [7caaaff](https://github.com/blynch6038/powerbuilding-tracker/commit/7caaaffcdaeb0d12252e85e89b4098fb64963b02) |
| 2026-10-24, 17:01:34 | Match exact 8-rep incline and 6-rep close-grip prescriptions | [0e3e750](https://github.com/blynch6038/powerbuilding-tracker/commit/0e3e750e281fc389dab6760a4f2d59c19cbbe5ca) |
| 2026-10-24, 17:01:57 | Show Week 10 max-test guidance only on Day 5 | [737cdce](https://github.com/blynch6038/powerbuilding-tracker/commit/737cdced0b24f60dac7dbf5f81565e17e9009493) |
| 2026-10-24, 17:02:41 | Style native-like substitution and RPE dropdown selectors | [360c8ac](https://github.com/blynch6038/powerbuilding-tracker/commit/360c8ac48c2df539fd57faef8150d8de878551a3) |
| 2026-10-24, 17:02:49 | Enable styled mobile-friendly RPE and substitute dropdowns | [196d016](https://github.com/blynch6038/powerbuilding-tracker/commit/196d01635cfa18e4733993280a5d2b7c12a3e09e) |
| 2026-10-24, 17:03:58 | Align lower-body substitutions and protect the bench max-test attempts | [024aa63](https://github.com/blynch6038/powerbuilding-tracker/commit/024aa63740cf01ba6d2cb6daee003ad2004301b4) |
| 2026-10-24, 19:24:00 | Fix local exercise substitution loading and preserve workout data on storage errors | [258ada0](https://github.com/blynch6038/powerbuilding-tracker/commit/258ada03a40e684df9bb9afe9b352c3f0fc645bc) |
| 2026-10-24, 19:24:13 | Display recoverable error screen instead of blank workout page | [dd8033b](https://github.com/blynch6038/powerbuilding-tracker/commit/dd8033bf53aa0262b6311eea1d71e2073a97d2e4) |
| 2026-10-24, 19:24:19 | Protect workout interface with runtime error boundary | [c0da001](https://github.com/blynch6038/powerbuilding-tracker/commit/c0da0018257f3483e1e0d15e0ae4c69f98905f4f) |
| 2026-10-24, 19:27:48 | Fix blank screen caused by missing Week 10 volume scheme at module startup | [69b96e5](https://github.com/blynch6038/powerbuilding-tracker/commit/69b96e5a3b23699a85ed4a4daed6bf262239f52f) |
| 2026-10-24, 19:28:04 | Add runtime program-generation regression test for all 10 weeks | [ac1cc98](https://github.com/blynch6038/powerbuilding-tracker/commit/ac1cc98f085546b2e94657b542bc938079f5cb79) |
| 2026-10-24, 19:28:10 | Run all-week runtime regression test on every deployment | [0a89fd2](https://github.com/blynch6038/powerbuilding-tracker/commit/0a89fd264b2ab09f07350f0a3958c44eddf89688) |
| 2026-10-24, 19:44:08 | Add conservative bench-goal and RPE-based accessory load recommendation engine | [7ec10bd](https://github.com/blynch6038/powerbuilding-tracker/commit/7ec10bd12f9cf665eee9e50824c6bcfd4853bdee) |
| 2026-10-24, 19:44:19 | Display non-binding adaptive weight recommendations beside original prescriptions | [9dfca05](https://github.com/blynch6038/powerbuilding-tracker/commit/9dfca05efeb6ca675de3b4149934805d6a50d08f) |
| 2026-10-24, 19:44:26 | Style bench and accessory recommendation cards | [8c4f3ad](https://github.com/blynch6038/powerbuilding-tracker/commit/8c4f3ade60d1517d27ef5ac3207baa5a1ff5bead) |
| 2026-10-24, 19:44:30 | Load weight recommendation styling | [9ce6937](https://github.com/blynch6038/powerbuilding-tracker/commit/9ce693700a9c62943b178c63c167097a4412c78c) |
| 2026-10-24, 19:44:48 | Test bench plan preservation, RPE holds and accessory progression | [155f0c7](https://github.com/blynch6038/powerbuilding-tracker/commit/155f0c795b25b97400fab9a6ea67a346ba642e1f) |
| 2026-10-24, 19:44:54 | Run adaptive workout recommendation tests on deployment | [dad9603](https://github.com/blynch6038/powerbuilding-tracker/commit/dad96033fb6db66cb2d45208761a2aa3f91de10b) |
| 2026-10-24, 21:22:42 | Restore imported Week 1 records: pull cloud before syncing stale local drafts and isolate conflicts | [2934a0f](https://github.com/blynch6038/powerbuilding-tracker/commit/2934a0ff4b9f01b8d59b242df470a17a6bca1e2a) |
| 2026-10-24, 21:22:51 | Refresh workout history even if a pending sync operation fails | [8db349b](https://github.com/blynch6038/powerbuilding-tracker/commit/8db349ba755104c1d90c9f8e267a956782af14b5) |
| 2026-10-24, 21:26:47 | Show completed Day 5 records directly from Supabase even when local IndexedDB misses rows | [151ac70](https://github.com/blynch6038/powerbuilding-tracker/commit/151ac70763e8945ddd0bc43a368cb59847eb923e) |
| 2026-10-24, 21:29:54 | Fix volume bench exercise ID trailing dash so Week 1 Friday records display | [7d977ec](https://github.com/blynch6038/powerbuilding-tracker/commit/7d977ecc2b4aa58dbc59217be31941e321c62256) |
| 2026-10-24, 21:30:07 | Prevent regression of Friday bench saved-record mapping | [d77514f](https://github.com/blynch6038/powerbuilding-tracker/commit/d77514f0430f6359fb8bcf9d5bc617f38e60e560) |
| 2026-10-24, 21:33:46 | Match original spreadsheet's rep-range formatting on all workout days | [ae3ad2d](https://github.com/blynch6038/powerbuilding-tracker/commit/ae3ad2ddfab24505e7a6eface29e3b841f243cf4) |
| 2026-10-24, 21:34:17 | Verify all 10 weeks against original workbook prescriptions and warm-up sets | [8399925](https://github.com/blynch6038/powerbuilding-tracker/commit/8399925a6ce705ba06976d5f468b15c5acd78384) |
| 2026-10-24, 21:35:02 | Correct hack squat rep range to exact source workbook notation | [12bb5cf](https://github.com/blynch6038/powerbuilding-tracker/commit/12bb5cff24358114c0155623aa979518ec3242a2) |
| 2026-10-25, 07:32:53 | Serve Powerbuilding PWA at custom domain root | [b4de69f](https://github.com/blynch6038/powerbuilding-tracker/commit/b4de69f497bbef5adfadd88d756f044395550c0f) |
| 2026-10-25, 07:33:02 | Use custom-domain origin for Supabase password-reset redirects | [38e943b](https://github.com/blynch6038/powerbuilding-tracker/commit/38e943bfe91c5958b33180b9c1ea81acbbc3b6cf) |
| 2026-10-25, 07:33:09 | Declare custom GitHub Pages domain power.lynchnetwork.com | [c3a7978](https://github.com/blynch6038/powerbuilding-tracker/commit/c3a79780b4b6b67a14adc167672c3e2a78963405) |
| 2026-10-27, 06:08:48 | Allow exercise substitutions for current or future weeks without modifying logged history | [5d7c1f9](https://github.com/blynch6038/powerbuilding-tracker/commit/5d7c1f92ee8bc6581b246abb2f6d65d1bbd4eabe) |
| 2026-10-27, 06:09:30 | Apply substitutions only where the original exercise exists in future program weeks | [1b2c3e2](https://github.com/blynch6038/powerbuilding-tracker/commit/1b2c3e2be28bb7e755b91bc5f59b3b1d29d705d8) |
| 2026-10-27, 18:32:32 | Remember and restore the last selected workout per web account | [62d0d76](https://github.com/blynch6038/powerbuilding-tracker/commit/62d0d768bad3c07444c36c1e26f6dee8cd75823b) |
| 2026-10-27, 20:45:04 | Complete Day 3 program defaults and history-safe exercise choices | [47e70bd](https://github.com/blynch6038/powerbuilding-tracker/commit/47e70bd618275632803a7b1490999f5638158086) |
| 2026-10-27, 20:47:30 | Merge pull request #2 from blynch6038/codex/complete-day3-exercise-changes — Complete Day 3 defaults and preserve exercise histories | [02767d0](https://github.com/blynch6038/powerbuilding-tracker/commit/02767d0372006888769fbeadf1e064f945128fb2) |

## Validation and release status

Historical validation results are recorded in [Day 3 batch](docs/day3-batch.md). The recorded checks include TypeScript, program/recommendation and substitution tests, and a production PWA build. Live authenticated cross-device acceptance remains unverified in those records. A commit timestamp is not a confirmed Pages deployment timestamp.

For future work, add a dated entry with the change, commit or PR link, validation performed, and any remaining release checks. Keep each platform's implementation history in its own repository.

