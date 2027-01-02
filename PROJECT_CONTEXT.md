# Power Builder — original iOS and web development context

**Baseline:** 2027-01-01 (America/New_York) · **Application version:** 1.1.0  
**Status:** Phase 1 released; Phase 2A implementation and hardening merged with owner approval and all branch checks passing. Main release verification and authenticated device acceptance remain open. Phase 2B/2C not approved or implemented. See [Phase 1 acceptance and Phase 2 audit](PHASE_2_SYNC_AUDIT.md).

## 1. Scope and authority

This is the shared handoff document for ChatGPT, Codex and developers of the **original** Power Builder applications only. Power Builder Custom development is paused. Do not inspect, change, deploy or migrate the Custom applications as part of original-app work. This document contains no account data, secrets or personal workout history.

| Platform | Repository | Phase 2A application merge baseline |
| --- | --- | --- |
| Web | [powerbuilding-tracker](https://github.com/blynch6038/powerbuilding-tracker) | `f68a287b1ffdc3c5b9f3aabe85d25ae1b3e20248` |
| iOS | [PowerBuilder-iOS](https://github.com/blynch6038/PowerBuilder-iOS) | `b7da4f23d3f71839dd5998e2c5f368a0f8b66490` |

These immutable commits are the Phase 2A application merges; subsequent documentation-only commits may advance main without changing application behavior. Both repositories use `main`. The production web origin is https://power.lynchnetwork.com. The native app uses Xcode Cloud/TestFlight. Keep the two original apps synchronized; do not assume an iOS change automatically reaches web or vice versa.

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
- Distinct recommendation engines: web `src/pb2Model.ts` and native `PlanLoad` in `PowerBuilder/Models.swift`. First-session estimates can use comparable completed ten-week history from the same account, matching movement and unit; adjust for reps/RPE and round down to available increments. Later weeks use the latest comparable completed working-set evidence on the same weekday, including partial/excused sessions for safety; only qualifying fully finished sessions can increase load. Week 5 is manual at target RPE 6; normal deload does not replace the working baseline, but high effort/short distance or failed targets must be considered for safety. Training gaps and incomplete/excused sessions hold load where safe; missing RPE/reps cause a conservative repeat; low reps or RPE 10 prompt review of a lower load. Qualifying barbell/dumbbell progress uses 5 lb; other/special wrist guidance asks for smallest available controlled increase. Confirm exact rules in code before changing; do not assume legacy and 2.0 algorithms are identical.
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

**Observed gap:** Both eight-week iOS and web Finish workout require at least one completed set; a completely excused travel/recovery day therefore needs explicit design and acceptance testing rather than marking it finished by inventing a result. Current weekly denominator subtracts excused sets. Phase 1 shared recovery tests cover conservative guidance after skipped/partial sessions and breaks; whole-day/multi-day lifecycle and real-device acceptance remain open.

## 5. Release and evidence baseline (read-only review)

| Artifact | Evidence / status |
| --- | --- |
| Original web 1.1.0 | [PR #29](https://github.com/blynch6038/powerbuilding-tracker/pull/29), Phase 1 released Dec 31; [web validation](https://github.com/blynch6038/powerbuilding-tracker/actions/runs/53052907662), [migration replay](https://github.com/blynch6038/powerbuilding-tracker/actions/runs/53052907648) and [Pages](https://github.com/blynch6038/powerbuilding-tracker/actions/runs/53052907651) passed on released main. |
| Original iOS 1.1.0 | [PR #24](https://github.com/blynch6038/PowerBuilder-iOS/pull/24), Phase 1 released Dec 31; [native contracts/parity/simulator CI](https://github.com/blynch6038/PowerBuilder-iOS/actions/runs/53052916935) and Xcode Cloud combined status succeeded. Build 41 previously reported available in TestFlight; no new App Store Connect or installed-device check. |
| Program / recovery fixture parity | Both main-branch plan JSON objects compared recursively (40 workouts, no semantic differences); 29 shared recovery fixture arrays equal. Targeted released web PB2 suite rerun locally, passed; iOS CI reported 7,514 legacy parity scenarios and simulator success. |
| Database contract | Source and disposable CI replay reviewed; live database not queried. See Phase 2 audit for shared schema/RLS/revision validation gaps. |
| Live application acceptance | Pending. No user records or authenticated device/browser edits performed. CI and model validation are not proof of real cross-device operation. |

The web main deployment workflow triggers on pushes to main (and manual dispatch), builds with Node 24 / pnpm 10.15.1 frozen dependencies, and publishes to GitHub Pages. Native main is tied to the existing Xcode Cloud release workflow. Use documentation branches and draft PRs; do not merge or trigger production releases without authorization.

### Outstanding branches / risk register

- [Web PR #18](https://github.com/blynch6038/powerbuilding-tracker/pull/18) and [iOS PR #13](https://github.com/blynch6038/PowerBuilder-iOS/pull/13): older parallel recommendation hardening / account-isolation drafts, open and reported not mergeable at baseline. They predate 1.1.0; validation was explicitly deferred in their descriptions. Audit against main before deciding whether to close, rebase or selectively reimplement. Never merge stale drafts blindly.
- [Web PR #1](https://github.com/blynch6038/powerbuilding-tracker/pull/1): old open draft for backend documentation/test dependency; reported not mergeable. Review whether superseded; do not revive blindly.
- The exact released main CI checks queried returned success, not a current failed build. Historical Git failures and actual TestFlight availability still require checking if reported again.
- Eight-week recovery day skip, independent weekly browsing, account isolation, and recommendation behavior following excused or incomplete workouts require targeted regression and authenticated device acceptance. Broader exercise catalog expansion is not in this baseline; existing choices should remain safe and stable.
- No changes to application code, release workflow, database or production were made to establish this baseline.

### Phase 2A — synchronization reliability (owner-approved merge)

- iOS [PR #26](https://github.com/blynch6038/PowerBuilder-iOS/pull/26), web [PR #31](https://github.com/blynch6038/powerbuilding-tracker/pull/31) merged. Exact reviewed branch heads: iOS `5048e9e64d70c7366b5995eea57b3b1c20b1ab26`, web `4594725a8c4e9ce3f271e7a0e6911b5e056bdbc4`.
- Final branch push and PR validation all passed: [iOS](https://github.com/blynch6038/PowerBuilder-iOS/actions/runs/53218082919), [web](https://github.com/blynch6038/powerbuilding-tracker/actions/runs/53218088062), [disposable migration replay](https://github.com/blynch6038/powerbuilding-tracker/actions/runs/53218088048). 7,514 legacy parity scenarios, 29 shared recovery scenarios and new stale-response/RPE/conflict review tests passed.
- Account-fenced synchronization, keyset paging, direct confirmation of missing rows, acknowledged-version rebasing of newer edits, independent retries and aggregate status are implemented. Older numeric versions and stale eight-week response snapshots are rejected; RPE-only pending edits are preserved; conflict resolution requires the reviewed local/cloud versions.
- No database change or production history edits were made. Uncertain lost ACK handling remains conservative, and malformed PB2 payload handling is Phase 2B. Main deployment, TestFlight distribution and authenticated device acceptance must be verified separately. Do not infer live acceptance from CI.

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

Phase 1 automated/read-only acceptance is complete within scope; physical device and authenticated isolated-backend acceptance remain pending. See [Phase 1 acceptance and Phase 2 synchronization/data integrity audit](PHASE_2_SYNC_AUDIT.md) for frozen evidence, findings S01–S10, severity, remediation and test gates.

1. Complete remaining isolated-account/device acceptance with explicit authorization; do not modify personal production history for testing.
2. Phase 2A: monitor approved release and complete device acceptance of implemented account fencing, version ACK/retry, independent failures, authoritative pulls, stale-version/RPE protection and reviewed conflict resolution.
3. Phase 2B: shared PB2 payload validation, migration inventory and RLS/revision compatibility verification using disposable infrastructure. No production SQL without separate approval.
4. Phase 2C: explicit excused-day state and reopen, complete conflict review/backup, weekly and RPE UX parity. Preserve both plans' actual history and recommendation protections.
5. Retain older PRs unchanged. Power Builder Custom remains paused. Begin application implementation only after owner approval; use paired isolated branches and a separate release decision.

This baseline is a living technical handoff, not a release authorization or certification of live behavior.

## Phase 2C — recovery and weekly review candidate (2027-01-01)

Owner approved development on isolated original-app branches only. Phase 2B (schema/payload validation), hosted or isolated test environment, and Power Builder Custom remain on hold. No production data access or changes, migrations, merge or release.

- Introduce explicit eight-week workout payload status `excused` with no completion timestamp or fabricated set results. All previously completed, individually excused, and unlogged/draft fields are unchanged; day-level exclusion is derived for weekly completion. Reopen changes only status to paused. Finished workouts and conflicted workouts cannot be excused/reopened; a multi-day batch is one local transaction in the selected week. Account, revision and pending sync rules remain in effect.
- Weekly browsing expands a day independently of the active workout; only the explicit Open workout action changes selection. Single-day recovery in the workout, multi-day recovery under More → Weekly training completion, History and Program indicate excused separately from finished. A wholly excused week is not reported as failed training. Existing legacy ten-week recovery/RPE controls and fixed prescriptions are retained; regression tests must pass. Existing RPE half-point and clear controls are retained, not redesigned.
- Compatibility hardening: released clients do not recognize the new terminal status and can write to or finish an excused day. Adding a legacy completion timestamp is not safe: an old client can count that day as completed and recommend a load increase. Keep the status separate from completion.
- Compatibility-first rollout: both candidates ship with the static whole-day recovery creation and upload gate OFF. Single/batch excuse controls are unavailable and the model refuses new excuses; pending excused payloads are retained and blocked from upload without stopping ordinary rows. Readers still recognize and lock existing excused days; reopening remains supported. Individual set excusal is unchanged. This is the first compatibility release candidate, not activation of whole-day recovery. No automatic remote toggle or server-side enforcement is included.
- Activation requires a separately approved change after verifying that all authorized iOS installations and web sessions (including cached/offline clients) use the compatible reader/writer. If that cannot be established, leave the gate off and revisit server-side enforcement in Phase 2B. A stale legacy client can still overwrite an excused day after activation; simultaneous deployment alone is insufficient. Do not roll back to a legacy client after activation without a separately reviewed data-preserving plan.
- Synthetic mixed-version testing with the released web logic confirms ordinary records remain interoperable while the gate is off, the upload gate prevents an artificially staged pending excuse from reaching the mock server, and a deliberately activated excuse remains vulnerable to a legacy writer. No authenticated device acceptance or production data access is implied.
- Local model and mocked two-client synchronization tests exercise partial/blank day, exact reopen, account fence, same-week batch rollback, conflict, offline save and retry. Native contract and simulator CI must pass on the exact candidate. Real-device and authenticated backend acceptance remain deferred, not certified. Conflict review/backup enhancement and broader payload/RLS work remain out of scope.
- Final UI review corrections: weekly day disclosure shows each exercise with outstanding sets (unlogged on finished days, none on fully excused days), preserving the selected variation and independent active workout. A conflicting session displays review-required before any finished/excused label; a fully accounted but not finished session shows review rather than complete. Both clients use equivalent read-only presentation rules; no data or activation gate change. Native and web model regression cases cover blank, partial, finished, excused and conflicting sessions.
