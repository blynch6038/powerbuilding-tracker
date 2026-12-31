# Power Builder — original iOS and web development context

**Baseline:** 2026-12-31 (America/New_York) · **Application version:** 1.1.0  
**Status:** Repository and historical CI baseline; authenticated device acceptance remains open.

## 1. Scope and authority

This is the shared handoff document for ChatGPT, Codex and developers of the **original** Power Builder applications only. Power Builder Custom development is paused. Do not inspect, change, deploy or migrate the Custom applications as part of original-app work. This document contains no account data, secrets or personal workout history.

| Platform | Repository | Main baseline (before this document) |
| --- | --- | --- |
| Web | [powerbuilding-tracker](https://github.com/blynch6038/powerbuilding-tracker) | `12b54f48cd3936eb7acb775cc9bb3d896b7787ed` |
| iOS | [PowerBuilder-iOS](https://github.com/blynch6038/PowerBuilder-iOS) | `744cda1789c0d1039e3ad83679dfe65652e6c816` |

These were the latest main commits returned by GitHub during the baseline review. Both repositories use `main`. The production web origin is https://power.lynchnetwork.com. The native app uses Xcode Cloud/TestFlight. Keep the two original apps synchronized; do not assume an iOS change automatically reaches web or vice versa.

Source code and current migrations govern actual behavior. User-approved requirements govern intended behavior. When they differ, document the discrepancy and agree on a fix; do not silently change an existing rule. This document supersedes stale release assumptions in older README/changelog entries, not their historical records.

## 2. Architecture and data integrity

- Web: React/TypeScript, Vite PWA, IndexedDB (Dexie), Supabase Auth and PostgreSQL. Native: SwiftUI, account-scoped atomic local caches, Keychain sessions, JavaScriptCore for the legacy shared program/recommendation runtime. Workouts save locally before sync; reconnect and explicit sync retry.
- Both clients use the original shared Power Builder backend and invited-user authentication. Use the same signed-in account on each platform. Preserve RLS, membership checks, account isolation, pending offline edits, stable movement/slot identities and all historical records. Do not expose service-role keys, credentials, account identifiers, or private data.
- Ten-week history uses the original `set_logs` and exercise substitution/note contracts. Set and substitution synchronization gained version-aware compare-and-swap and explicit conflict resolution in earlier releases; do not regress to blind last-write-wins. Keep append-only notes and per-account isolation.
- Eight-week workouts use a distinct `pb2_workouts` contract, keyed by account and stable day ID with UUID revision and JSON workout snapshot/results. Conditional writes prevent silent overwrites. Conflicts preserve local and cloud versions for explicit resolution in Program. Do not merge the two plans' history tables or overwrite prior snapshots.
- The eight-week migration was reported applied in the original iOS release; web requires no additional migration. Do not reapply it or execute production SQL without separate approval and validation. No database access or production data changes were performed in this baseline.
- Plan selection and displayed day are per-account, device-local preferences. Switching plans is reversible and must preserve history and unsynced edits. Export backups before destructive actions. Backup export is not necessarily in-app restore.

## 3. Program contracts

### Original ten-week program
- Ten weeks × five training days (50 workouts); bench-focused programmed progression, prescribed warm-ups, Week 9 taper and Week 10 max test. Preserve programmed bench targets and protections; do not treat every exercise as an RPE-only progression.
- Actual set data and prescribed values must remain distinguishable. History, progress, notes, substitutions, catch-up logging and exercise ordering preserve the original program identities.
- Weight guidance for non-fixed loads uses the highest-numbered completed working set of the prior matching movement/session, not a session average; respect completion and maximum valid session RPE safeguards (including conservative holds after breaks). Exclude warm-ups, deleted/incomplete sets, excused sets and other movements/accounts. A substitution has its own progression history. Never interpret an absent RPE as zero effort or fabricate a completed set.
- Record dumbbell load per dumbbell and reps per arm; use 5 lb per-dumbbell progression when qualified. Volume counts both arms; barbell/machine load is total. Keep Farmer Carry load per hand and current 50-yard distance convention; separate distance/carry metrics from lifting volume. Do not retroactively reinterpret historical numbers.

### Power Builder 2.0 — eight-week program
- Shipped in original version 1.1.0, not a replacement for the ten-week plan. Select **Switch Training Plan** in Program or Settings. The bundled JSON is the canonical program snapshot, not a runtime PDF parser.
- Web `src/EightWeekPlan.json`; iOS `PowerBuilder/EightWeekPlan.json`. On the baseline, both parsed JSON trees compare equal (different raw blob hashes but zero semantic field differences), eight weeks, 40 unique workout slots, five per week.
- Monday Upper Body A; Tuesday Lower Body A + Forearms; Wednesday Upper Body B; Thursday Lower Body B; Friday rest; Saturday Cardio & Abs; Sunday yoga. Week 5 is a deload. Use the bundled JSON for exact exercises, alternatives, sets, reps, rest, load, distance and duration. Keep unilateral movements counted as one set covering both sides.
- Approved baseline movements include high-rep dumbbell curls, single-arm reverse-grip cable pushdowns, landmine rotational press, incline dumbbell triceps extensions and suitcase carries. Preserve the short Monday and longer Saturday structure. Do not hand-edit prescriptions independently between clients.
- Distinct recommendation engines: web `src/pb2Model.ts` and native `PlanLoad` in `PowerBuilder/Models.swift`. First-session estimates can use comparable completed ten-week history from the same account, matching movement and unit; adjust for reps/RPE and round down to available increments. Later weeks use matching movement on the same weekday in a finished prior eight-week workout, excluding Week 5. Week 5 is manual at target RPE 6. Missing RPE/reps cause a conservative repeat; low reps or RPE 10 prompt review of a lower load. Qualifying barbell/dumbbell progress uses 5 lb; other/special wrist guidance asks for smallest available controlled increase. Confirm exact rules in code before changing; do not assume legacy and 2.0 algorithms are identical.
- Eight-week workouts support exercise variation before any set entry, set logging, exercise ordering, notes, actual load/reps/duration/distance/RPE, partial completion and separate history/progress. Finishing locks a workout after confirmation. Current code is not a general-purpose plan builder or unlimited importer.

## 4. UI, recovery and parity requirements

User-approved workflow: logging should remain the primary action. Excusing sets/days for recovery or travel must not count as missed required work or automatically penalize progression; do not create fake completed sets or modify actual history. Preserve completed sets, allow explicit reopening when the workout can be edited, and offer conservative load guidance after breaks.

| Capability | Original ten-week | Eight-week baseline |
| --- | --- | --- |
| Plan choice | Retains last week/day | Reversible, separate account-scoped selection |
| Logging and history | Prescribed/actual distinction; correction/catch-up | Local drafts, completion locks, finished history |
| Recovery | Individual, exercise, day and same-week multi-day excuses were delivered in Dec 16 PRs | Set/exercise excuses and weekly exclusion visible in code; whole-day/multi-day feature parity not established |
| RPE | 1–10 quick two-row picker, half points and clear | Shared web picker/native set UI; confirm accessible touch and value parity on actual devices |
| Weekly review | More → Weekly training completion; independent review selection, with Progress analytics retained | Weekly screen and summary exist; test whether opening another day changes the active workout and whether catch-up/reopen parity is complete |
| Substitutions | Current/future applicable weeks; stable identity | Bundled movement choices before logging; no general builder |
| Synchronization | Version-aware set and substitution contracts | Separate revision-aware workout contract |

December 23 native UI change moved Excuse set to the set-header ellipsis, away from Log Set, with explicit confirmation/cancel. Preserve that safety pattern on both clients. Weekly completion is its own screen under More, not a large block in the active workout. Use the established orange theme and compact one-tap RPE controls; no unrelated redesign. Keep Settings under More and weekly adherence in Progress.

**Observed gap:** Eight-week web Finish workout requires at least one completed set; a completely excused travel/recovery day therefore needs explicit design and acceptance testing rather than marking it finished by inventing a result. Current weekly denominator subtracts excused sets. Verify iOS behavior, whole-day/multi-day handling, and that skipped/partially completed sessions cannot inadvertently increase recommendations. The earlier ten-week hold-after-break behavior is a requirement, not evidence that 2.0 already implements it fully.

## 5. Release and evidence baseline (read-only review)

| Artifact | Evidence / status |
| --- | --- |
| Original web 1.1.0 | [PR #27](https://github.com/blynch6038/powerbuilding-tracker/pull/27), merged Dec 24 at 9:30 PM EST; web validation, migration validation and GitHub Pages deployment on the baseline commit completed successfully (recorded Actions results). |
| Original iOS 1.1.0 | [PR #22](https://github.com/blynch6038/PowerBuilder-iOS/pull/22), merged Dec 24 at 9:18 PM EST; Validate iOS push workflows and Xcode Cloud combined commit status reported success. Build 39 was reported in the Dec 25 review; current TestFlight distribution/install not independently checked. |
| Program JSON parity | Both main-branch JSON objects compared recursively; no semantic differences. |
| Database contract | Migration and test history reviewed; production database not queried during this baseline. |
| Live application acceptance | No authenticated device/browser work was performed during this review. Latest GitHub CI success is not proof of live cross-device functionality. |

The web main deployment workflow triggers on pushes to main (and manual dispatch), builds with Node 24 / pnpm 10.15.1 frozen dependencies, and publishes to GitHub Pages. Native main is tied to the existing Xcode Cloud release workflow. Use documentation branches and draft PRs; do not merge or trigger production releases without authorization.

### Outstanding branches / risk register

- [Web PR #18](https://github.com/blynch6038/powerbuilding-tracker/pull/18) and [iOS PR #13](https://github.com/blynch6038/PowerBuilder-iOS/pull/13): older parallel recommendation hardening / account-isolation drafts, open and reported not mergeable at baseline. They predate 1.1.0; validation was explicitly deferred in their descriptions. Audit against main before deciding whether to close, rebase or selectively reimplement. Never merge stale drafts blindly.
- [Web PR #1](https://github.com/blynch6038/powerbuilding-tracker/pull/1): old open draft for backend documentation/test dependency; reported not mergeable. Review whether superseded; do not revive blindly.
- The latest main CI checks queried returned success, not a current failed build. Historical Git failures and actual TestFlight availability still require checking if reported again.
- Eight-week recovery day skip, independent weekly browsing, account isolation, and recommendation behavior following excused or incomplete workouts require targeted regression and authenticated device acceptance. Broader exercise catalog expansion is not in this baseline; existing choices should remain safe and stable.
- No changes to application code, release workflow, database or production were made to establish this baseline.

## 6. Development and release checklist

1. Read this document, both current main branches and relevant PRs; capture exact heads before work. Review `README.md`, `CHANGELOG.md` and `docs/SwitchTrainingPlan.md` (web) or `Docs/SwitchTrainingPlan.md` (iOS). Older docs contain historical implementation detail and may lag current code.
2. Isolate each approved change in a branch; use paired PRs when behavior crosses clients. State scope, affected program, account/history impact, expected parity, tests, and rollback. Do not mix original and Custom development.
3. Web: install using the pinned lockfile (`pnpm install --frozen-lockfile`); run `pnpm run build` (typecheck, legacy program/recommendation, substitutions, notes, performance, charts, bulk history, weekly completion, PB2 contracts, Vite/theme). Run `pnpm run test:pb2` for targeted eight-week coverage. Confirm migration replay stays disposable.
4. iOS: run `sh Scripts/test-native.sh` and the simulator build on macOS; for legacy shared logic follow README generation/parity commands (`node Scripts/generate-training.cjs ../powerbuilding-tracker` and `node Scripts/test-recommendation-parity.cjs ../powerbuilding-tracker`). Use matching pinned web source; verify regenerated bundle and native contracts. Do not claim native build success from Linux.
5. Compare both plan JSON trees and behavioral fixtures (prior comparable load, missing/high RPE, partial/fully excused session, break, week 5, units, substitutions, no mixed-user data). Confirm fixed legacy bench rules and analytics.
6. With an authorized disposable test account, perform web→iOS and iOS→web sync, including offline relaunch/reconnect, RPE halves/clear, cancel/confirm excuse, travel day skip/reopen, partial finish, independent review, notes, exercise order, different workout day, conflicts (both choices), backup and switching back with pending edits. Verify a second test account cannot see first-account records. Use no real user history for destructive tests.
7. Before release, record required checks on exact PR heads, confirm deploy targets, approve any migration separately with backup/rollback, and obtain owner approval for release. Verify main Actions/Pages status, Xcode Cloud build and actual TestFlight availability; distinguish merged, deployed, installed and accepted.
8. Update this shared document in both repositories whenever behavior/scope/release decisions change. Keep it free of secrets, personal data and speculative completion claims. Record unresolved decisions and tests explicitly and keep source commits/PR links current.

## 7. Next development priorities

1. Validate original iOS/web release and cross-device behavior with a disposable account (no production data changes).
2. Resolve eight-week recovery/adherence gaps: whole-day and same-week multi-day excusing, safe confirmation, no progression penalty, accurate progress, and reopen where appropriate. Regression-check the legacy plan.
3. Reconcile stale hardening drafts with main and verify recommendation/account isolation across both plans before approving any merge.
4. Maintain mirrored UI and training contracts, one-tap RPE, independent weekly training completion and safe logging; only implement new feature changes after explicit approval.

This baseline is a living technical handoff, not a release authorization or certification of live behavior.
