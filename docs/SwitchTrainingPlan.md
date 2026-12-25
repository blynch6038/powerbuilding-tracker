# Web Power Builder 2.0 (1.1.0)

Program and Settings offer **Switch Training Plan**. Existing ten-week data and selection stay intact. The same 40-workout JSON snapshot as iOS 1.1.0 is bundled; Friday and Sunday are rest and yoga, respectively. The active plan and displayed workout are device-local, per account. The new workouts use the existing authenticated `pb2_workouts` table, not original set_logs; no migration is required.

Progress, weekly completion, finished history, substitutes (before logging), notes, exercise order, repetitions, distance, duration, load and RPE are available. A finished workout is locked. New/edited workouts are durably stored in IndexedDB before syncing. Revisions use conditional updates; a concurrent edit preserves both versions in Program for explicit conflict resolution. Export JSON backup includes both plans and conflict copies. Sync on reconnect, periodically, or using the header button.

## Verification
- Run npm run build (includes the original suite and test:pb2).
- Use an authorized disposable test account on iOS and web. Switch to 2.0 on both; log a set on web, sync and verify on iOS; repeat in reverse; verify substitution, RPE, cardio duration, yards per side, order, notes and completion.
- Edit one workout offline on both platforms, reconnect and verify both versions can be reviewed and resolved.
- Switch back to the original plan and check previous history and pending edits.
- Sign in with another account and verify workouts are isolated; test offline relaunch.
