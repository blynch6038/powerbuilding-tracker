import React, { useEffect, useMemo, useState } from 'react';
import type {
  DayName,
  ExerciseSubstitution,
  WorkoutLog,
  WorkoutPatch,
} from './types';
import { program } from './program';
import { alternativeExercises, resolveExercise } from './substitutions';
import {
  buildBulkPlan,
  changedDraft,
  historyId,
  originalExercise,
  recordedExerciseName,
  type HistoryDraft,
} from './bulkHistory';
import { commitHistoryBatch } from './bulkHistoryStorage';
import HUDDialog from './HUDDialog';
import './history.css';
import { isDumbbellExercise, isFarmerCarry } from './loadConvention';
const days: DayName[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const dayName = (day: string) => 'Day ' + (days.indexOf(day as DayName) + 1);
const summary = (row: WorkoutLog) =>
  `${row.weight ?? '—'} lb × ${row.reps ?? '—'} · RPE ${row.rpe ?? '—'} · ${row.done ? 'complete' : 'incomplete'}`;
export default function HistoryEditor({
  userId,
  logs,
  choices,
  initialWeek,
  onSaved,
  onRefresh,
}: {
  userId: string;
  logs: WorkoutLog[];
  choices: ExerciseSubstitution[];
  initialWeek: number;
  onSaved: () => Promise<void>;
  onRefresh: () => Promise<void>;
}) {
  const [week, setWeek] = useState(String(initialWeek)),
    [day, setDay] = useState('all'),
    [query, setQuery] = useState(''),
    [state, setState] = useState('all'),
    [warmups, setWarmups] = useState(false),
    [missing, setMissing] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set()),
    [drafts, setDrafts] = useState<Record<string, HistoryDraft>>({}),
    [review, setReview] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const [fillWeight, setFillWeight] = useState(''),
    [fillReps, setFillReps] = useState(''),
    [fillRPE, setFillRPE] = useState(''),
    [fillDone, setFillDone] = useState('keep'),
    [fillExercise, setFillExercise] = useState('');
  const own = useMemo(
    () => logs.filter((r) => r.user_id === userId && !r.deleted_at),
    [logs, userId],
  );
  const rows = useMemo(() => {
    const all = [...own];
    if (missing && week !== 'all')
      for (const workout of program[Number(week) - 1].workouts)
        for (const original of workout.exercises) {
          const replacement = choices.find(
            (c) =>
              c.user_id === userId &&
              c.week === Number(week) &&
              c.day === workout.day &&
              c.exercise_id === original.id,
          )?.replacement;
          const ex = resolveExercise(original, replacement);
          for (let n = 1; n <= ex.sets; n++) {
            const id = historyId(userId, Number(week), workout.day, ex.id, n);
            if (!logs.some((l) => l.id === id))
              all.push({
                id,
                user_id: userId,
                week: Number(week),
                day: workout.day,
                exercise_id: ex.id,
                set_number: n,
                weight: null,
                reps: null,
                rpe: null,
                done: false,
                updated_at: '',
                deleted_at: null,
                dirty: 0,
              });
          }
        }
    return all
      .filter(
        (r) =>
          (week === 'all' || r.week === Number(week)) &&
          (day === 'all' || r.day === day) &&
          (warmups || !r.exercise_id.endsWith('-warmup')) &&
          (state === 'all' || (state === 'done' ? r.done : !r.done)) &&
          recordedExerciseName(r).toLowerCase().includes(query.toLowerCase()),
      )
      .sort(
        (a, b) =>
          a.week - b.week ||
          days.indexOf(a.day) - days.indexOf(b.day) ||
          recordedExerciseName(a).localeCompare(recordedExerciseName(b)) ||
          a.set_number - b.set_number,
      );
  }, [own, logs, choices, userId, week, day, query, state, warmups, missing]);
  const changes = Object.values(drafts).filter(changedDraft);
  useEffect(() => {
    if (!changes.length) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changes.length]);
  function stage(
    row: WorkoutLog,
    patch: WorkoutPatch = {},
    replacement?: string,
  ) {
    setDrafts((current) => {
      const original = originalExercise(row);
      const first: HistoryDraft = current[row.id] || {
        before: { ...row },
        missing: row.updated_at === '',
        patch: {},
        replacement: '',
        choiceBefore: choices.find(
          (c) =>
            c.user_id === userId &&
            c.week === row.week &&
            c.day === row.day &&
            c.exercise_id === original?.id,
        ),
      };
      const draft = {
        ...first,
        remove: false,
        patch: { ...first.patch, ...patch },
        replacement: replacement ?? first.replacement,
      };
      const next = { ...current };
      if (changedDraft(draft)) next[row.id] = draft;
      else delete next[row.id];
      return next;
    });
    setMessage('');
  }
  function removeRows(targets: WorkoutLog[]) {
    const existing = targets.filter(
      (r) => r.updated_at !== '' && !r.deleted_at && r.user_id === userId,
    );
    if (!existing.length) return;
    setDrafts((current) => {
      const next = { ...current };
      for (const row of existing)
        next[row.id] = {
          before: current[row.id]?.before || { ...row },
          missing: false,
          patch: {},
          replacement: '',
          remove: true,
        };
      return next;
    });
    setMessage(
      `${existing.length} sets marked for deletion. Review and save to confirm.`,
    );
  }
  function fill() {
    const picked = rows.filter((r) => selected.has(r.id));
    if (!picked.length) return;
    const patch: WorkoutPatch = {};
    if (fillWeight !== '') patch.weight = Number(fillWeight);
    if (fillReps !== '') patch.reps = Number(fillReps);
    if (fillRPE !== '')
      patch.rpe = fillRPE === 'clear' ? null : Number(fillRPE);
    if (fillDone !== 'keep') patch.done = fillDone === 'done';
    for (const row of picked)
      stage(row, patch, fillExercise.trim() || undefined);
    setMessage(
      `Applied to ${picked.length} selected visible sets. Review changes before saving.`,
    );
  }
  function selectAll() {
    const all = rows.length > 0 && rows.every((r) => selected.has(r.id));
    setSelected((current) => {
      const next = new Set(current);
      for (const row of rows) {
        if (all) next.delete(row.id);
        else next.add(row.id);
      }
      return next;
    });
  }
  const preview = useMemo(() => {
    try {
      return {
        plan: changes.length
          ? buildBulkPlan(
              userId,
              changes,
              logs,
              choices,
              new Date().toISOString(),
              () => 'preview',
            )
          : null,
        error: '',
      };
    } catch (e) {
      return {
        plan: null,
        error: e instanceof Error ? e.message : 'Review this batch.',
      };
    }
  }, [drafts, logs, choices, userId]);
  async function save() {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await commitHistoryBatch(userId, changes);
      setDrafts({});
      setSelected(new Set());
      setReview(false);
      setMessage(`${result.sets} sets saved on this device. Synchronizing…`);
      try {
        await onSaved();
        setMessage(
          `${result.sets} sets saved. See the sync indicator above for cloud status.`,
        );
      } catch {
        setMessage(
          `${result.sets} sets saved on this device; sync is pending. Retry from Sync now.`,
        );
      }
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : 'Save failed. Your drafts are kept.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function refresh() {
    setBusy(true);
    try {
      await onRefresh();
      setMessage(
        'Refresh requested. Check the sync indicator above. Drafts were kept; changed records are flagged at review.',
      );
    } catch {
      setMessage('Could not refresh cloud history. Your drafts are kept.');
    } finally {
      setBusy(false);
    }
  }
  function backup() {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            exported_at: new Date().toISOString(),
            logs: own,
            substitutions: choices.filter((c) => c.user_id === userId),
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob),
      link = document.createElement('a');
    link.href = url;
    link.download = 'powerbuilder-history-backup.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const selectedVisible = rows.filter((r) => selected.has(r.id)).length;
  const exerciseNames = [
    ...new Set(
      program.flatMap((w) =>
        w.workouts.flatMap((d) => d.exercises.flatMap(alternativeExercises)),
      ),
    ),
  ].sort();
  return (
    <div className="history-editor">
      <section className="exercise">
        <h2>Bulk edit past workouts</h2>
        <p>
          Filter your history, edit individual cells or apply values to selected
          sets, then review and save one batch. Dumbbell weights are per
          dumbbell; reps are per arm, and volume counts both arms.
        </p>
        <p>
          Exercise corrections apply only to the selected past workouts. The
          original entries are retained as incomplete; corrected entries count
          toward progress. Saved corrections sync to your other devices.
        </p>
        <div className="history-actions">
          <button onClick={backup}>Download backup</button>
          <button disabled={busy} onClick={() => void refresh()}>
            Refresh history
          </button>
        </div>
      </section>
      <fieldset disabled={busy} className="history-filters">
        <legend>Find workouts</legend>
        <label>
          Week
          <select value={week} onChange={(e) => setWeek(e.target.value)}>
            <option value="all">All weeks</option>
            {program.map((w) => (
              <option key={w.week} value={w.week}>
                Week {w.week}
              </option>
            ))}
          </select>
        </label>
        <label>
          Training day
          <select value={day} onChange={(e) => setDay(e.target.value)}>
            <option value="all">All days</option>
            {days.map((d) => (
              <option key={d} value={d}>
                {dayName(d)}
                {d === 'Saturday' ? ' · max test' : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          Exercise search
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. deadlift"
          />
        </label>
        <label>
          Set status
          <select value={state} onChange={(e) => setState(e.target.value)}>
            <option value="all">All entries</option>
            <option value="done">Completed</option>
            <option value="open">Incomplete</option>
          </select>
        </label>
        <label className="history-check">
          <input
            type="checkbox"
            checked={warmups}
            onChange={(e) => setWarmups(e.target.checked)}
          />
          Include warm-ups
        </label>
        <label className="history-check">
          <input
            type="checkbox"
            checked={missing}
            disabled={week === 'all'}
            onChange={(e) => setMissing(e.target.checked)}
          />
          Show unlogged planned sets{week === 'all' ? ' (choose a week)' : ''}
        </label>
      </fieldset>
      <fieldset disabled={busy} className="history-fill">
        <legend>Apply to {selectedVisible} selected visible sets</legend>
        <p>Blank fields leave existing values unchanged.</p>
        <label>
          Weight · lb
          <input
            type="number"
            min="0"
            max="3000"
            step="0.5"
            value={fillWeight}
            onChange={(e) => setFillWeight(e.target.value)}
            placeholder="Unchanged"
          />
        </label>
        <label>
          Actual reps/count
          <input
            type="number"
            min="0"
            max="1000"
            value={fillReps}
            onChange={(e) => setFillReps(e.target.value)}
            placeholder="Unchanged"
          />
        </label>
        <label>
          RPE
          <select value={fillRPE} onChange={(e) => setFillRPE(e.target.value)}>
            <option value="">Unchanged</option>
            <option value="clear">Clear RPE</option>
            {Array.from({ length: 19 }, (_, i) => 1 + i * 0.5).map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <label>
          Completion
          <select
            value={fillDone}
            onChange={(e) => setFillDone(e.target.value)}
          >
            <option value="keep">Unchanged</option>
            <option value="done">Completed</option>
            <option value="open">Incomplete</option>
          </select>
        </label>
        <label>
          Correct exercise
          <input
            list="history-exercise-names"
            value={fillExercise}
            maxLength={100}
            onChange={(e) => setFillExercise(e.target.value)}
            placeholder="Keep recorded exercise"
          />
        </label>
        <datalist id="history-exercise-names">
          {exerciseNames.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <button disabled={!selectedVisible} onClick={fill}>
          Apply to selected
        </button>
        <button
          disabled={
            !rows.some((r) => selected.has(r.id) && r.updated_at !== '')
          }
          onClick={() => removeRows(rows.filter((r) => selected.has(r.id)))}
        >
          Delete selected sets
        </button>
      </fieldset>
      <div className="history-toolbar">
        <span>
          {rows.length} visible sets · {changes.length} unsaved changes
          {changes.filter((d) => !rows.some((r) => r.id === d.before.id)).length
            ? ' (includes hidden rows)'
            : ''}
        </span>
        <button disabled={!rows.length || busy} onClick={selectAll}>
          {rows.length && rows.every((r) => selected.has(r.id))
            ? 'Deselect visible'
            : 'Select visible'}
        </button>
        <button
          disabled={!selected.size || busy}
          onClick={() => setSelected(new Set())}
        >
          Clear selection
        </button>
      </div>
      <div className="history-table-wrap">
        <table className="history-table">
          <caption>Recorded sets — edits stay in draft until saved</caption>
          <thead>
            <tr>
              <th scope="col">Select</th>
              <th scope="col">Workout / exercise</th>
              <th scope="col">Set</th>
              <th scope="col">Weight · lb</th>
              <th scope="col">Reps/count</th>
              <th scope="col">RPE</th>
              <th scope="col">Done</th>
              <th scope="col">Draft</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const draft = drafts[row.id],
                value = { ...row, ...draft?.patch },
                original = originalExercise(row),
                label = `Week ${row.week} ${dayName(row.day)} ${recordedExerciseName(row)} set ${row.set_number}`;
              return (
                <tr key={row.id} className={draft ? 'has-draft' : ''}>
                  <td>
                    <input
                      disabled={busy}
                      type="checkbox"
                      aria-label={'Select ' + label}
                      checked={selected.has(row.id)}
                      onChange={(e) =>
                        setSelected((current) => {
                          const next = new Set(current);
                          if (e.target.checked) next.add(row.id);
                          else next.delete(row.id);
                          return next;
                        })
                      }
                    />
                  </td>
                  <td>
                    <strong>
                      W{row.week} · {dayName(row.day)}
                    </strong>
                    <span>{recordedExerciseName(row)}</span>
                    {isDumbbellExercise(row.exercise_id) && (
                      <small>Weight per dumbbell · reps per arm</small>
                    )}
                    {isFarmerCarry(row.exercise_id) && (
                      <small>Weight per hand · distance in meters</small>
                    )}
                    {row.updated_at === '' && (
                      <small>Unlogged planned set</small>
                    )}
                    {original && !row.exercise_id.endsWith('-warmup') && (
                      <select
                        disabled={busy}
                        aria-label={'Correct exercise for ' + label}
                        value={draft?.replacement || ''}
                        onChange={(e) => stage(row, {}, e.target.value)}
                      >
                        <option value="">Keep recorded exercise</option>
                        {[
                          ...new Set([
                            ...alternativeExercises(original),
                            draft?.replacement || '',
                          ]),
                        ]
                          .filter(Boolean)
                          .map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                      </select>
                    )}
                  </td>
                  <th scope="row">{row.set_number}</th>
                  {(['weight', 'reps', 'rpe'] as const).map((field) => (
                    <td key={field}>
                      <input
                        disabled={busy}
                        type="number"
                        aria-label={field + ' for ' + label}
                        min={field === 'rpe' ? 1 : 0}
                        max={
                          field === 'weight'
                            ? 3000
                            : field === 'reps'
                              ? 1000
                              : 10
                        }
                        step={field === 'reps' ? 1 : 0.5}
                        value={value[field] ?? ''}
                        onChange={(e) =>
                          stage(row, {
                            [field]:
                              e.target.value === ''
                                ? null
                                : Number(e.target.value),
                          })
                        }
                      />
                    </td>
                  ))}
                  <td>
                    <input
                      disabled={busy}
                      aria-label={'Completed ' + label}
                      type="checkbox"
                      checked={value.done}
                      onChange={(e) => stage(row, { done: e.target.checked })}
                    />
                  </td>
                  <td>
                    {draft?.remove && <small>Marked for deletion</small>}
                    {draft ? (
                      <button
                        disabled={busy}
                        onClick={() =>
                          setDrafts((current) => {
                            const next = { ...current };
                            delete next[row.id];
                            return next;
                          })
                        }
                      >
                        Revert
                      </button>
                    ) : (
                      <small>—</small>
                    )}
                    {row.updated_at !== '' && !draft?.remove && (
                      <>
                        <button
                          disabled={busy}
                          onClick={() => removeRows([row])}
                        >
                          Delete set
                        </button>
                        <button
                          disabled={busy}
                          onClick={() =>
                            removeRows(
                              own.filter(
                                (r) =>
                                  r.week === row.week &&
                                  r.day === row.day &&
                                  r.exercise_id === row.exercise_id,
                              ),
                            )
                          }
                        >
                          Delete exercise
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && (
          <p>
            No matching sets. Change filters or show unlogged planned sets for
            one week.
          </p>
        )}
      </div>
      <div className="history-save">
        <button
          className="primary"
          disabled={!changes.length || busy}
          onClick={() => setReview(true)}
        >
          Review {changes.length} changes
        </button>
        <button
          disabled={!changes.length || busy}
          onClick={() => {
            setDrafts({});
            setMessage('Drafts discarded. Saved records were not changed.');
          }}
        >
          Discard all drafts
        </button>
        <p role="status">{message}</p>
      </div>
      {review && (
        <HUDDialog
          title="Review history changes"
          onClose={() => {
            if (!busy) setReview(false);
          }}
        >
          <p>
            {changes.length} sets across{' '}
            {
              new Set(changes.map((d) => d.before.week + ':' + d.before.day))
                .size
            }{' '}
            workouts. Nothing changes until you save.
          </p>
          {changes.map((d) => {
            const original = originalExercise(d.before),
              after = { ...d.before, ...d.patch };
            if (original && d.replacement)
              after.exercise_id = resolveExercise(original, d.replacement).id;
            return (
              <article className="history-review" key={d.before.id}>
                <h3>
                  Week {d.before.week} · {dayName(d.before.day)} · Set{' '}
                  {d.before.set_number}
                </h3>
                <p>
                  Before: {recordedExerciseName(d.before)} · {summary(d.before)}
                  {d.missing ? ' (new entry)' : ''}
                </p>
                <p>
                  After:{' '}
                  {d.remove
                    ? 'Deleted from workout history'
                    : `${recordedExerciseName(after)} · ${summary(after)}`}
                </p>
                {after.exercise_id !== d.before.exercise_id && (
                  <small>
                    {!preview.error &&
                    logs.some(
                      (row) =>
                        row.id !== d.before.id &&
                        row.exercise_id === after.exercise_id &&
                        row.week === after.week &&
                        row.day === after.day &&
                        row.set_number === after.set_number,
                    )
                      ? 'Matching replacement entry will be kept unchanged. '
                      : ''}
                    Original retained as incomplete; exercise choice changes for
                    this workout only. Existing exercise notes stay with their
                    original entries.
                  </small>
                )}
              </article>
            );
          })}
          {preview.error && (
            <p role="alert" className="error">
              {preview.error}
            </p>
          )}
          <p>
            Deleted sets are removed from recorded history, not the training
            program. Each change gets a history note. Offline saves wait for
            synchronization. Keep the app open until sync completes after
            changing exercise identities.
          </p>
          <button
            className="primary"
            disabled={busy || !!preview.error || !preview.plan?.notes.length}
            onClick={() => void save()}
          >
            {busy
              ? 'Saving…'
              : changes.some((d) => d.remove)
                ? 'Confirm deletion and save'
                : 'Save reviewed changes'}
          </button>
          <p role="status">{message}</p>
        </HUDDialog>
      )}
    </div>
  );
}
