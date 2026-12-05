import WeeklyCompletion, { WeeklyAdherence } from './WeeklyCompletion';
import HistoryEditor from './HistoryEditor';
import ProgressCharts from './ProgressCharts';
import AppUpdate from './AppUpdate';
import HUDDialog from './HUDDialog';
import {
  WorkoutHUD,
  WorkoutRecap,
  GoalProgress,
  ExerciseProgress,
} from './PerformanceHUD';
import { ExerciseNotes } from './ExerciseNotes';
import React, { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import type {
  DayName,
  Exercise,
  WorkoutLog,
  WorkoutPatch,
  TabName,
  ExerciseSubstitution,
} from './types';
import { createRoot } from 'react-dom/client';
import { supabase, db, idFor, synchronize } from './client';
import { program, maxTest } from './program';
import './style.css';
import './selectors.css';
import './recommendations.css';
import PasswordPanel from './PasswordPanel';
import WarmupRows from './WarmupRows';
import AppErrorBoundary from './AppErrorBoundary';
import {
  alternativeExercises,
  canonicalExerciseName,
  resolveExercise,
  substitutionWeeks,
} from './substitutions';
import {
  readWorkoutSelection,
  rememberWorkoutSelection,
} from './workoutSelection';
import { recommendWeight } from './recommendations';
import { completed } from './performance';
import { isDumbbellExercise, isFarmerCarry } from './loadConvention';
// Keep the theme after all base/component CSS in the production bundle.
import './hud.css';
const dayLabel = (day: DayName): string =>
  ({
    Monday: 'Day 1',
    Tuesday: 'Day 2',
    Wednesday: 'Day 3',
    Thursday: 'Day 4',
    Friday: 'Day 5',
    Saturday: 'Day 6',
  })[day] || day;
const historyExerciseName = (ex: Exercise, id: string) =>
  id === ex.id
    ? canonicalExerciseName(ex.originalName || ex.name)
    : canonicalExerciseName(
        id.split('--sub--').slice(1).join('--sub--').replace(/-/g, ' '),
      );
function App() {
  const [resetMode, setResetMode] = useState(false),
    [resetSent, setResetSent] = useState(false),
    [resetBusy, setResetBusy] = useState(false),
    [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [error, setError] = useState(''),
    [week, setWeek] = useState(1),
    [day, setDay] = useState<DayName>('Monday'),
    [tab, setTab] = useState<TabName>(
      location.hash === '#history' ? 'History' : 'Today',
    ),
    [logs, setLogs] = useState<WorkoutLog[]>([]),
    [cloudLogs, setCloudLogs] = useState<WorkoutLog[]>([]),
    [substitutions, setSubstitutions] = useState<ExerciseSubstitution[]>([]),
    [status, setStatus] = useState('Ready'),
    [newPassword, setNewPassword] = useState(''),
    [passwordSetup, setPasswordSetup] = useState(false);
  const [overview, setOverview] = useState(false),
    [order, setOrder] = useState<string[]>([]);
  const [applyFuture, setApplyFuture] = useState(true);
  const [restoredUser, setRestoredUser] = useState<string | null>(null);
  useEffect(() => {
    setRestoredUser(null);
    setWeek(1);
    setDay('Monday');
    setLogs([]);
    setCloudLogs([]);
    setSubstitutions([]);
    if (!user) return;
    const saved = readWorkoutSelection(user.id);
    setWeek(saved.week);
    setDay(saved.day);
    setRestoredUser(user.id);
  }, [user?.id]);
  useEffect(() => {
    if (!user || restoredUser !== user.id) return;
    rememberWorkoutSelection(user.id, week, day);
  }, [user?.id, restoredUser, week, day]);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user || null);
      setLoading(false);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user || null);
      if (
        event === 'PASSWORD_RECOVERY' ||
        (event === 'SIGNED_IN' && location.hash.includes('type=invite'))
      )
        setPasswordSetup(true);
    });
    return () => subscription.unsubscribe();
  }, []);
  async function reload() {
    if (!user) return;
    try {
      const [savedLogs, savedChoices] = await Promise.all([
        db.logs.where('user_id').equals(user.id).toArray(),
        db.substitutions.where('user_id').equals(user.id).toArray(),
      ]);
      setLogs(savedLogs);
      setSubstitutions(savedChoices);
    } catch (e) {
      setStatus(
        'Local storage problem: ' +
          (e instanceof Error ? e.message : 'Unknown error'),
      );
    }
  }
  async function sync() {
    if (!user || !navigator.onLine) return;
    setStatus('Syncing');
    try {
      await synchronize(user.id, (rows) =>
        setCloudLogs(rows.map((row) => ({ ...row, dirty: 0 }) as WorkoutLog)),
      );
      const pending = await db.logs
        .where('user_id')
        .equals(user.id)
        .filter((l) => l.dirty === 1)
        .count();
      setStatus(
        pending ? pending + ' set edits pending sync or conflict' : 'Synced',
      );
    } catch (e) {
      setStatus(
        'Sync paused: ' + (e instanceof Error ? e.message : 'Unknown error'),
      );
    } finally {
      await reload();
    }
  }
  useEffect(() => {
    reload();
    if (user) sync();
  }, [user?.id]);
  useEffect(() => {
    const timer = setInterval(() => sync(), 45000),
      online = () => sync();
    window.addEventListener('online', online);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', online);
    };
  }, [user?.id]);
  const displayedLogs = React.useMemo(() => {
    const merged = new Map<string, WorkoutLog>();
    for (const row of cloudLogs.filter((x) => x.user_id === user?.id))
      merged.set(row.id, row);
    for (const row of logs.filter((x) => x.user_id === user?.id)) {
      const remote = merged.get(row.id);
      if (!remote || row.dirty || row.updated_at >= remote.updated_at)
        merged.set(row.id, row);
      // Preserve server-imported completed sets instead of displaying an incomplete local draft.
      if (remote?.done && !row.done && row.updated_at < remote.updated_at)
        merged.set(row.id, remote);
    }
    return [...merged.values()];
  }, [logs, cloudLogs, user?.id]);
  const workout =
    program[week - 1].workouts.find((w) => w.day === day) ||
    program[week - 1].workouts[0];
  const orderKey =
    'exercise-order:' + user?.id + ':' + week + ':' + workout.day;
  useEffect(() => {
    try {
      const value = JSON.parse(localStorage.getItem(orderKey) || '[]');
      setOrder(
        Array.isArray(value) ? value.filter((x) => typeof x === 'string') : [],
      );
    } catch {
      setOrder([]);
    }
  }, [orderKey]);
  const orderedExercises = [...workout.exercises].sort(
    (a, b) =>
      (order.indexOf(a.id) < 0
        ? 100 + workout.exercises.indexOf(a)
        : order.indexOf(a.id)) -
      (order.indexOf(b.id) < 0
        ? 100 + workout.exercises.indexOf(b)
        : order.indexOf(b.id)),
  );
  function moveExercise(index: number, direction: number) {
    const ids = orderedExercises.map((e) => e.id);
    [ids[index], ids[index + direction]] = [ids[index + direction], ids[index]];
    try {
      localStorage.setItem(orderKey, JSON.stringify(ids));
      setOrder(ids);
    } catch {
      setStatus('Could not save exercise order on this device');
    }
  }
  const chosen = (ex: Exercise) =>
    substitutions.find(
      (x) => x.id === user!.id + ':' + week + ':' + workout.day + ':' + ex.id,
    )?.replacement || ex.name;
  const activeExercise = (ex: Exercise): Exercise =>
    resolveExercise(ex, chosen(ex));
  async function changeExercise(ex: Exercise, replacement: string) {
    const weeks = substitutionWeeks(
      program,
      week,
      workout.day,
      ex.id,
      applyFuture,
    );
    const now = new Date().toISOString();
    try {
      await db.transaction('rw', db.substitutions, async () => {
        const values: ExerciseSubstitution[] = [];
        for (const w of weeks) {
          const id = user!.id + ':' + w + ':' + workout.day + ':' + ex.id;
          const prior = await db.substitutions.get(id);
          values.push({
            id,
            user_id: user!.id,
            week: w,
            day: workout.day,
            exercise_id: ex.id,
            replacement,
            updated_at: now,
            version: prior?.version,
            conflictRemoteChoice: prior?.conflictRemoteChoice,
            dirty: 1,
          });
        }
        await db.substitutions.bulkPut(values);
      });
      await reload();
      setStatus('Exercise choice saved on device • pending sync');
    } catch (e) {
      setStatus(
        'Exercise choice could not be saved: ' +
          (e instanceof Error ? e.message : 'Storage unavailable'),
      );
    }
  }
  async function save(
    ex: Exercise,
    n: number,
    patch: WorkoutPatch,
    originalDay: DayName = workout.day,
  ) {
    const id = idFor(user!.id, week, originalDay, ex.id, n);
    const old =
      (await db.logs.get(id)) || displayedLogs.find((l) => l.id === id);
    if (old?.deleted_at)
      throw new Error('This set was deleted in shared history');
    const record: WorkoutLog = {
      id,
      user_id: user!.id,
      week,
      day: originalDay,
      exercise_id: ex.id,
      set_number: n,
      weight: null,
      reps: null,
      rpe: null,
      done: false,
      deleted_at: null,
      ...old,
      ...patch,
      updated_at: new Date().toISOString(),
      dirty: 1 as const,
    };
    if (record.done) {
      record.skipped = false;
      record.completed_at = old?.done
        ? (old.completed_at ?? null)
        : new Date().toISOString();
    } else {
      record.completed_at = null;
      if (patch.skipped === true) record.skipped = true;
    }
    if (
      (record.weight !== null &&
        (!Number.isFinite(record.weight) ||
          record.weight < 0 ||
          record.weight > 3000)) ||
      (record.reps !== null &&
        (!Number.isInteger(record.reps) ||
          record.reps < 0 ||
          record.reps > 1000)) ||
      (record.rpe !== null &&
        (!Number.isFinite(record.rpe) || record.rpe < 1 || record.rpe > 10))
    )
      throw new Error('Invalid set values');
    if (
      record.done &&
      (record.weight === null || record.reps === null || record.reps <= 0)
    )
      throw new Error(
        'Enter weight and actual reps before completing this set',
      );
    await db.logs.put(record);
    await reload();
    setStatus('Saved on device • pending sync');
    if (record.done && !old?.done) {
      window.dispatchEvent(new Event('powerbuilder:set-completed'));
      navigator.vibrate?.(30);
    }
  }
  async function resolveSubstitutionConflict(
    local: ExerciseSubstitution,
    useCloud: boolean,
  ) {
    const remote = local.conflictRemoteChoice;
    if (!remote) return;
    if (useCloud) {
      await db.substitutions.put({
        ...remote,
        dirty: 0,
        conflictRemoteChoice: undefined,
      });
    } else {
      await db.substitutions.put({
        ...local,
        version: remote.version,
        conflictRemoteChoice: undefined,
        updated_at: new Date().toISOString(),
        dirty: 1,
      });
    }
    await reload();
    setStatus(
      useCloud
        ? 'Exercise choice conflict resolved using cloud'
        : 'Device exercise choice queued against the reviewed cloud version',
    );
    if (!useCloud) await sync();
  }
  async function resolveSetConflict(local: WorkoutLog, useCloud: boolean) {
    const remote = local.conflictRemote;
    if (!remote) return;
    if (useCloud) {
      await db.logs.put({ ...remote, dirty: 0, conflictRemote: undefined });
    } else {
      await db.logs.put({
        ...local,
        version: remote.version,
        conflictRemote: undefined,
        restore_deleted: !!remote.deleted_at,
        updated_at: new Date().toISOString(),
        dirty: 1,
      });
    }
    await reload();
    setStatus(
      useCloud
        ? 'Conflict resolved using the cloud version'
        : 'Local version queued against the reviewed cloud version',
    );
    if (!useCloud) await sync();
  }
  async function signIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) setError(error.message);
  }
  async function requestPasswordLink(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setResetBusy(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo: new URL('/', window.location.origin).toString() },
      );
      if (resetError) throw resetError;
      setResetSent(true);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not send password email',
      );
    } finally {
      setResetBusy(false);
    }
  }
  async function exportBackup() {
    const data = await db.logs.where('user_id').equals(user!.id).toArray();
    const choices = await db.substitutions
      .where('user_id')
      .equals(user!.id)
      .toArray();
    const notes = await db.notes.where('user_id').equals(user!.id).toArray();
    const blob = new Blob(
      [
        JSON.stringify(
          {
            exported_at: new Date().toISOString(),
            logs: data,
            substitutions: choices,
            notes,
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    );
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'powerbuilding-backup.json';
    link.click();
    URL.revokeObjectURL(link.href);
  }
  if (loading) return <main className="login">Loading Powerbuilding…</main>;
  if (!user)
    return (
      <main className="login">
        <div className="logo">P</div>
        <h1>Powerbuilding.</h1>
        <p>Strength has a plan.</p>
        <form
          onSubmit={resetMode ? requestPasswordLink : signIn}
          className="panel"
        >
          <label>
            Email
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          {!resetMode && (
            <label>
              Password
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
          )}
          {error && <p className="error">{error}</p>}
          {resetMode && resetSent && (
            <p role="status">
              If this is an invited account, check your email for a secure
              password link. Check spam if needed.
            </p>
          )}
          <button className="primary" disabled={resetBusy}>
            {resetMode
              ? resetBusy
                ? 'Sending…'
                : 'Email me a password link'
              : 'Sign in'}
          </button>
          <button
            type="button"
            className="action"
            onClick={() => {
              setResetMode(!resetMode);
              setError('');
              setResetSent(false);
            }}
          >
            {resetMode ? 'Back to sign in' : 'Set up / reset password'}
          </button>
          <small>Invitation-only access</small>
        </form>
      </main>
    );
  if (passwordSetup)
    return (
      <main className="login">
        <div className="logo">P</div>
        <h1>Create your password</h1>
        <form
          className="panel"
          onSubmit={async (e) => {
            e.preventDefault();
            const { error } = await supabase.auth.updateUser({
              password: newPassword,
            });
            if (error) setError(error.message);
            else {
              setPasswordSetup(false);
              history.replaceState({}, '', location.pathname);
            }
          }}
        >
          <input
            type="password"
            required
            minLength={12}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="12+ character password"
          />
          {error && <p className="error">{error}</p>}
          <button className="primary">Save password</button>
        </form>
      </main>
    );
  const done = displayedLogs.filter(completed).length;
  return (
    <>
      <header className="top">
        <div className="brand">
          <b className="mark">P</b>
          <div>
            <strong>POWER BUILDER</strong>
            <small>PERFORMANCE HUD</small>
          </div>
        </div>
        <button onClick={sync}>↻</button>
      </header>
      <main className="screen">
        <AppUpdate />
        <p className="eyebrow">YOUR TRAINING SPACE</p>
        <h1>
          {tab === 'Today'
            ? 'IN SESSION'
            : tab === 'Program'
              ? 'YOUR PROGRAM'
              : tab === 'Progress'
                ? 'GETTING STRONGER'
                : tab === 'History'
                  ? 'EDIT WORKOUT HISTORY'
                  : 'Your account.'}
        </h1>
        <p className="status">
          ● {navigator.onLine ? status : 'Offline • saved on device'}
        </p>
        {tab === 'Today' && (
          <>
            <WeeklyCompletion
              key={user.id + ':' + week + ':' + workout.day}
              week={week}
              day={workout.day}
              userId={user.id}
              logs={displayedLogs}
              choices={substitutions}
              save={(s, patch) => save(s.exercise, s.setNumber, patch, s.day)}
            />
            <section className="week">
              <button onClick={() => setWeek(Math.max(1, week - 1))}>‹</button>
              <div>
                <small>TRAINING BLOCK</small>
                <h2>
                  Week {week} <span>/ 10</span>
                </h2>
              </div>
              <button onClick={() => setWeek(Math.min(10, week + 1))}>›</button>
            </section>
            <div className="days">
              {program[week - 1].workouts.map((w) => (
                <button
                  key={w.day}
                  className={w.day === workout.day ? 'selected' : ''}
                  onClick={() => setDay(w.day)}
                >
                  {'Day ' + (program[week - 1].workouts.indexOf(w) + 1)}
                </button>
              ))}
            </div>
            <section className="hero">
              <small>
                {'DAY ' + (program[week - 1].workouts.indexOf(workout) + 1)} •
                WEEK {week}
              </small>
              <h2>{workout.title}</h2>
              <p>
                {
                  displayedLogs.filter(
                    (l) =>
                      l.week === week &&
                      l.day === workout.day &&
                      l.done &&
                      !l.exercise_id.endsWith('-warmup'),
                  ).length
                }{' '}
                completed sets
              </p>
            </section>
            <WorkoutHUD
              key={orderKey}
              userId={user.id}
              week={week}
              day={workout.day}
              exercises={orderedExercises.map(activeExercise)}
              logs={displayedLogs}
              save={save}
              onSwap={(exerciseId) => {
                const el = document.getElementById('swap-' + exerciseId);
                el?.focus();
                el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
              onOverview={() => setOverview(true)}
            />
            <WorkoutRecap logs={displayedLogs} week={week} day={workout.day} />
            <h3>Exercise details &amp; warm-ups</h3>
            {overview && (
              <HUDDialog
                title="Workout overview"
                onClose={() => setOverview(false)}
              >
                <p>Reorder this workout on this device.</p>
                {orderedExercises.map((ex, i) => (
                  <div className="overview-row" key={ex.id}>
                    <div>
                      <b>{activeExercise(ex).name}</b>
                      <small>
                        {
                          displayedLogs.filter(
                            (l) =>
                              l.week === week &&
                              l.day === workout.day &&
                              l.exercise_id === activeExercise(ex).id &&
                              l.done &&
                              !l.deleted_at,
                          ).length
                        }
                        /{activeExercise(ex).sets} sets complete
                      </small>
                    </div>
                    <button
                      disabled={i === 0}
                      aria-label={'Move ' + activeExercise(ex).name + ' up'}
                      onClick={() => moveExercise(i, -1)}
                    >
                      ↑
                    </button>
                    <button
                      disabled={i === orderedExercises.length - 1}
                      aria-label={'Move ' + activeExercise(ex).name + ' down'}
                      onClick={() => moveExercise(i, 1)}
                    >
                      ↓
                    </button>
                  </div>
                ))}
              </HUDDialog>
            )}
            <label className="substitute-label">
              Exercise changes apply to
              <select
                value={applyFuture ? 'future' : 'current'}
                onChange={(e) => setApplyFuture(e.target.value === 'future')}
              >
                <option value="current">This week only</option>
                <option value="future">
                  This and future weeks where this exercise exists
                </option>
              </select>
            </label>
            {orderedExercises.map((ex, i) => (
              <section className="exercise" key={ex.id}>
                <div className="exerciseTitle">
                  <span>{String(i + 1).padStart(2, '0')}</span>
                  <div>
                    <h3>{activeExercise(ex).name}</h3>
                    <small>
                      {activeExercise(ex).sets} sets • {activeExercise(ex).reps}{' '}
                      reps{' '}
                      {activeExercise(ex).target !== null
                        ? '• ' + activeExercise(ex).target + ' lb target'
                        : ''}
                    </small>
                  </div>
                </div>
                <label className="substitute-label">
                  Exercise{' '}
                  <select
                    id={'swap-' + activeExercise(ex).id}
                    aria-label={'Substitute ' + ex.name}
                    value={activeExercise(ex).name}
                    onChange={(e) => changeExercise(ex, e.target.value)}
                  >
                    {[
                      ...new Set([
                        ...alternativeExercises(ex),
                        activeExercise(ex).name,
                      ]),
                    ].map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                {ex.sets > 0 && (
                  <div className="recommendation">
                    <strong>Weight recommendation</strong>
                    {(() => {
                      const recommendation = recommendWeight(
                        week,
                        workout.day,
                        activeExercise(ex),
                        displayedLogs,
                        user.id,
                      );
                      return (
                        <>
                          <div className="recommendation-head">
                            <span>
                              {recommendation.weight !== null ? (
                                <b>{recommendation.weight} lb</b>
                              ) : (
                                <b>Choose weight</b>
                              )}
                            </span>
                            <span>
                              {recommendation.isBenchGoal
                                ? 'Bench Goal Mode'
                                : 'Adaptive Accessory Mode'}
                            </span>
                          </div>
                          {ex.target !== null && (
                            <small>
                              Original prescribed target: {ex.target} lb
                            </small>
                          )}
                          <p>{recommendation.reason}</p>
                          {recommendation.previous && (
                            <small>Based on {recommendation.previous}</small>
                          )}
                          <small>
                            Suggestion only — enter the weight you actually use
                            below. Dumbbell weights are per dumbbell.
                          </small>
                        </>
                      );
                    })()}
                  </div>
                )}
                {ex.id === workout.exercises[0]?.id &&
                  activeExercise(ex).id === ex.id && (
                    <WarmupRows
                      exercise={ex}
                      userId={user!.id}
                      week={week}
                      day={workout.day}
                      logs={displayedLogs}
                      save={save}
                    />
                  )}
                {displayedLogs.some(
                  (l) =>
                    l.week === week &&
                    l.day === workout.day &&
                    l.exercise_id !== activeExercise(ex).id &&
                    (l.exercise_id === ex.id ||
                      l.exercise_id.startsWith(ex.id + '--sub--')),
                ) && (
                  <details>
                    <summary>Previous exercise entries (preserved)</summary>
                    {displayedLogs
                      .filter(
                        (l) =>
                          l.week === week &&
                          l.day === workout.day &&
                          l.exercise_id !== activeExercise(ex).id &&
                          (l.exercise_id === ex.id ||
                            l.exercise_id.startsWith(ex.id + '--sub--')),
                      )
                      .map((l) => (
                        <p key={l.id}>
                          {historyExerciseName(ex, l.exercise_id)} · Set{' '}
                          {l.set_number}: {l.weight ?? '—'} lb × {l.reps ?? '—'}{' '}
                          · RPE {l.rpe ?? '—'} {l.done ? '✓' : ''}{' '}
                          {l.deleted_at ? '(deleted)' : ''}
                        </p>
                      ))}
                  </details>
                )}
                <ExerciseNotes
                  key={user!.id + week + workout.day + activeExercise(ex).id}
                  userId={user!.id}
                  week={week}
                  day={workout.day}
                  exerciseId={activeExercise(ex).id}
                />
                <div className="working-heading">Working sets</div>
                <div className="row headings">
                  <span>SET</span>
                  <span>
                    {isFarmerCarry(activeExercise(ex).id)
                      ? 'LB/HAND'
                      : isDumbbellExercise(activeExercise(ex).id)
                        ? 'LB EACH'
                        : 'LB'}
                  </span>
                  <span>
                    {isFarmerCarry(activeExercise(ex).id)
                      ? 'YARDS'
                      : isDumbbellExercise(activeExercise(ex).id)
                        ? 'REPS/ARM'
                        : 'REPS'}
                  </span>
                  <span>RPE</span>
                  <span>✓</span>
                </div>
                {Array.from({ length: activeExercise(ex).sets }, (_, n) => {
                  const l = displayedLogs.find(
                    (x) =>
                      x.id ===
                      idFor(
                        user!.id,
                        week,
                        workout.day,
                        activeExercise(ex).id,
                        n + 1,
                      ),
                  );
                  return (
                    <div className="row" key={n}>
                      <b>{n + 1}</b>
                      {(['weight', 'reps', 'rpe'] as const).map((field) =>
                        field === 'rpe' ? (
                          <select
                            key={field}
                            aria-label={chosen(ex) + ' RPE set ' + (n + 1)}
                            value={l?.rpe ?? ''}
                            onChange={(e) =>
                              void save(activeExercise(ex), n + 1, {
                                rpe:
                                  e.target.value === ''
                                    ? null
                                    : Number(e.target.value),
                              }).catch((e) => setStatus(e.message))
                            }
                          >
                            <option value="">—</option>
                            {Array.from({ length: 10 }, (_, i) => (
                              <option key={i + 1} value={i + 1}>
                                {i + 1}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            key={field}
                            type="number"
                            inputMode="decimal"
                            aria-label={
                              chosen(ex) + ' ' + field + ' set ' + (n + 1)
                            }
                            placeholder={
                              field === 'weight' && activeExercise(ex).target
                                ? String(activeExercise(ex).target)
                                : '—'
                            }
                            value={
                              l?.[field] ??
                              (field === 'reps' &&
                              isFarmerCarry(activeExercise(ex).id)
                                ? 50
                                : '')
                            }
                            onChange={(e) =>
                              void save(activeExercise(ex), n + 1, {
                                [field]:
                                  e.target.value === ''
                                    ? null
                                    : Number(e.target.value),
                              }).catch((e) => setStatus(e.message))
                            }
                          />
                        ),
                      )}
                      <button
                        className={l?.done ? 'complete' : 'check'}
                        onClick={() =>
                          void save(activeExercise(ex), n + 1, {
                            done: !l?.done,
                            ...(isFarmerCarry(activeExercise(ex).id) &&
                            l?.reps == null
                              ? { reps: 50 }
                              : {}),
                          }).catch((e) => setStatus(e.message))
                        }
                      >
                        ✓
                      </button>
                    </div>
                  );
                })}
              </section>
            ))}
            {week === 10 && workout.day === 'Saturday' && (
              <section className="exercise">
                <h3>Day 5 • Bench Max Test</h3>
                <p>
                  Use a spotter and appropriate safeties. Attempt 225 lb only if
                  preceding sets move well.
                </p>
                <p>
                  Record the warm-up sets and the 205 lb readiness single and
                  225 lb goal attempt above.
                </p>
              </section>
            )}
          </>
        )}
        {tab === 'Program' &&
          program.map((w) => (
            <section className="exercise" key={w.week}>
              <h3>Week {w.week}</h3>
              {w.workouts.map((d) => (
                <button
                  className="programButton"
                  key={d.day}
                  onClick={() => {
                    setWeek(w.week);
                    setDay(d.day);
                    setTab('Today');
                  }}
                >
                  {'Day ' + (w.workouts.indexOf(d) + 1)} · {d.title} →
                </button>
              ))}
            </section>
          ))}
        {tab === 'Progress' && (
          <>
            <WeeklyAdherence
              userId={user.id}
              logs={displayedLogs}
              choices={substitutions}
            />
            <GoalProgress logs={displayedLogs} userId={user.id} />
            <ProgressCharts
              logs={displayedLogs}
              userId={user.id}
              choices={substitutions}
            />
            <ExerciseProgress logs={displayedLogs} />
            {done > 0 ? (
              <section className="hero">
                <small>TRAINING COMPLETION</small>
                <h2>{done} sets completed</h2>
                <p>Across your recorded history</p>
              </section>
            ) : (
              <section className="exercise">
                <p>Complete a working set to see progress.</p>
              </section>
            )}
          </>
        )}
        <section hidden={tab !== 'History'}>
          <HistoryEditor
            key={user.id}
            userId={user.id}
            logs={displayedLogs}
            choices={substitutions}
            initialWeek={week}
            onSaved={async () => {
              await reload();
              await sync();
            }}
            onRefresh={async () => {
              await sync();
            }}
          />
        </section>
        {tab === 'Settings' && (
          <>
            <PasswordPanel />
            {logs.filter((row) => row.user_id === user.id && row.conflictRemote)
              .length > 0 && (
              <section className="exercise">
                <h3>Sync conflicts</h3>
                <p>
                  Both versions are preserved. Choose which version to keep for
                  each set.
                </p>
                {logs
                  .filter(
                    (row) => row.user_id === user.id && row.conflictRemote,
                  )
                  .map((row) => (
                    <article className="panel" key={row.id}>
                      <b>
                        Week {row.week} · {row.day} · {row.exercise_id} · Set{' '}
                        {row.set_number}
                      </b>
                      <p>
                        On this device: {row.weight ?? '—'} lb ×{' '}
                        {row.reps ?? '—'} · RPE {row.rpe ?? '—'}
                      </p>
                      <p>
                        Cloud:{' '}
                        {row.conflictRemote!.deleted_at
                          ? 'Deleted'
                          : (row.conflictRemote!.weight ?? '—') +
                            ' lb × ' +
                            (row.conflictRemote!.reps ?? '—') +
                            ' · RPE ' +
                            (row.conflictRemote!.rpe ?? '—')}
                      </p>
                      <button
                        className="action"
                        onClick={() => void resolveSetConflict(row, true)}
                      >
                        Use cloud version
                      </button>
                      <button
                        className="action"
                        onClick={() => void resolveSetConflict(row, false)}
                      >
                        {row.conflictRemote!.deleted_at
                          ? 'Restore this device version'
                          : 'Keep this device version'}
                      </button>
                    </article>
                  ))}
              </section>
            )}
            {substitutions.filter(
              (row) => row.user_id === user.id && row.conflictRemoteChoice,
            ).length > 0 && (
              <section className="exercise">
                <h3>Exercise choice conflicts</h3>
                <p>
                  Choose which device’s exercise substitution should remain.
                </p>
                {substitutions
                  .filter(
                    (row) =>
                      row.user_id === user.id && row.conflictRemoteChoice,
                  )
                  .map((row) => (
                    <article className="panel" key={row.id}>
                      <b>
                        Week {row.week} · {row.day} · {row.exercise_id}
                      </b>
                      <p>On this device: {row.replacement}</p>
                      <p>Cloud: {row.conflictRemoteChoice!.replacement}</p>
                      <button
                        className="action"
                        onClick={() =>
                          void resolveSubstitutionConflict(row, true)
                        }
                      >
                        Use cloud choice
                      </button>
                      <button
                        className="action"
                        onClick={() =>
                          void resolveSubstitutionConflict(row, false)
                        }
                      >
                        Keep this device choice
                      </button>
                    </article>
                  ))}
              </section>
            )}
            <section className="exercise">
              <h3>Account & data</h3>
              <p>
                <a href="/support/">Support</a> ·{' '}
                <a href="/privacy/">Privacy Policy</a>
              </p>
              <p>{user!.email}</p>
              <button className="action" onClick={sync}>
                Sync now
              </button>
              <button className="action" onClick={exportBackup}>
                Export JSON backup
              </button>
              <button
                className="action"
                onClick={() => supabase.auth.signOut()}
              >
                Sign out
              </button>
              <small>
                Entries are saved locally, then synchronized. Back up before
                clearing browser data.
              </small>
            </section>
          </>
        )}
      </main>
      <nav>
        {['Today', 'Program', 'Progress', 'History', 'Settings'].map((t) => (
          <button
            key={t}
            className={tab === t ? 'active' : ''}
            onClick={() => {
              setTab(t as TabName);
              history.replaceState(
                {},
                '',
                location.pathname +
                  location.search +
                  (t === 'History' ? '#history' : ''),
              );
            }}
          >
            <span aria-hidden="true">
              {t === 'Today'
                ? '◉'
                : t === 'Program'
                  ? '☷'
                  : t === 'Progress'
                    ? '▥'
                    : t === 'History'
                      ? '✎'
                      : '⚙'}
            </span>
            {t === 'Today' ? 'Workout' : t}
          </button>
        ))}
      </nav>
    </>
  );
}
createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);
