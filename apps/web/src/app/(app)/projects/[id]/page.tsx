'use client';

import {
  formatDate,
  formatINR,
  type ProjectDto,
  type ProjectStage,
  type ProjectTotals,
} from '@zerodue/shared';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ui } from '@/components/ui';
import { typedToPaise } from '@/lib/amount';
import { messageFor } from '@/lib/errors';
import { attempt } from '@/lib/notices';
import { useCategories } from '@/lib/queries';
import { deleteProject, updateProject, useProject, useProjectView } from '@/lib/projects';
import { Loading } from '@/components/loading';

const day = (iso: string) => formatDate(iso);
const plain = (paise: number | null | undefined) => (paise ? String(paise / 100) : '');

function StageTable({ project, rows }: { project: ProjectDto; rows: ProjectTotals }) {
  const [error, setError] = useState<string | null>(null);

  async function saveStages(next: ProjectStage[]) {
    try {
      await updateProject(project.id, { stages: next });
      setError(null);
    } catch (e) {
      setError(messageFor(e, 'Could not save the stages.'));
    }
  }
  const change = (index: number, patch: Partial<ProjectStage>) =>
    saveStages(project.stages.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  const money = (value: string) => {
    const paise = typedToPaise(value.replace(/[,₹\s]/g, ''));
    return paise > 0 ? paise : null;
  };

  async function addStage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get('stage') ?? '').trim();
    if (!name) return setError('Give the stage a name.');
    if (project.stages.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      return setError('There is already a stage with that name.');
    }
    await saveStages([...project.stages, { name }]);
    form.reset();
  }

  return (
    <section aria-label="Stages" className="flex flex-col gap-3">
      <h2 className="font-medium">Stages</h2>
      {project.stages.length === 0 ? (
        <p className={ui.muted}>
          Stages split the project into parts (foundation, plumbing, fuel…), each with its own
          budget and the amount you have agreed to pay.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {project.stages.map((stage, index) => {
            const row = rows.stages[index]!;
            const over = row.budgetPaise !== null && row.actualPaise > row.budgetPaise;
            return (
              <li key={stage.name} className={ui.card + ' flex flex-col gap-2'}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium">{stage.name}</span>
                  <span
                    className={
                      over ? 'font-semibold text-red-700 dark:text-red-300' : 'font-semibold'
                    }
                  >
                    {formatINR(Math.max(0, row.actualPaise))} spent
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className={ui.label}>
                    Budget (₹)
                    <input
                      aria-label={`${stage.name} budget`}
                      inputMode="decimal"
                      defaultValue={plain(stage.budgetPaise)}
                      key={`b-${stage.name}-${stage.budgetPaise}`}
                      onBlur={(e) => {
                        const next = money(e.target.value);
                        if (next !== (stage.budgetPaise ?? null))
                          void change(index, { budgetPaise: next });
                      }}
                      className={ui.input}
                    />
                  </label>
                  <label className={ui.label}>
                    Agreed to pay (₹)
                    <input
                      aria-label={`${stage.name} agreed amount`}
                      inputMode="decimal"
                      defaultValue={plain(stage.committedPaise)}
                      key={`c-${stage.name}-${stage.committedPaise}`}
                      onBlur={(e) => {
                        const next = money(e.target.value);
                        if (next !== (stage.committedPaise ?? null))
                          void change(index, { committedPaise: next });
                      }}
                      className={ui.input}
                    />
                  </label>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <Link
                    href={`/add?project=${project.id}&stage=${encodeURIComponent(stage.name)}`}
                    className={ui.link + ' min-h-11'}
                  >
                    Add spending
                  </Link>
                  <button
                    type="button"
                    className="min-h-11 px-2 underline"
                    onClick={() =>
                      window.confirm(
                        `Remove the stage "${stage.name}"? Spending tagged to it stays in the project.`,
                      ) && void saveStages(project.stages.filter((_, i) => i !== index))
                    }
                  >
                    Remove
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={addStage} className="flex gap-2" noValidate>
        <label className={ui.label + ' flex-1'}>
          New stage
          <input name="stage" className={ui.input} placeholder="Flooring" />
        </label>
        <button type="submit" className={ui.secondary + ' self-end'}>
          Add
        </button>
      </form>
      {error && (
        <p role="alert" className={ui.error}>
          {error}
        </p>
      )}
    </section>
  );
}

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const project = useProject(id);
  const view = useProjectView(project);
  const categories = useCategories();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (project === undefined) {
    return (
      <main className={ui.page}>
        <Loading />
      </main>
    );
  }
  if (project === null) {
    return (
      <main className={ui.page}>
        <p className={ui.card}>This project no longer exists.</p>
        <Link href="/projects" className={ui.link}>
          All projects
        </Link>
      </main>
    );
  }

  const totals = view?.totals;
  const names = new Map((categories ?? []).map((c) => [c.id, c.name]));

  async function saveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') ?? '').trim();
    const start = String(form.get('start') ?? '');
    const end = String(form.get('end') ?? '');
    const auto = form.get('auto') === 'on';
    const budget = typedToPaise(String(form.get('budget') ?? '').replace(/[,₹\s]/g, ''));
    setSaved(false);
    if (!name) return setError('Give the project a name.');
    if (auto && !(start && end))
      return setError('Automatic tagging needs a start and an end date.');
    if (start && end && end < start) return setError('The end date is before the start date.');
    try {
      await updateProject(project!.id, {
        name,
        budgetPaise: budget > 0 ? budget : null,
        startDate: start || null,
        endDate: end || null,
        autoTagByDate: auto,
        countsTowardBudget: form.get('counts') === 'on',
        note: String(form.get('note') ?? '').trim() || null,
      });
      setError(null);
      setSaved(true);
    } catch (e) {
      setError(messageFor(e, 'Could not save the project.'));
    }
  }

  return (
    <main className={ui.page}>
      <header className="flex items-center justify-between">
        <h1 className={ui.title}>{project.name}</h1>
        <Link href="/projects" className={ui.link + ' min-h-12'}>
          Back
        </Link>
      </header>
      {project.status === 'CLOSED' && <p className={ui.muted}>This project is closed.</p>}

      {totals && (
        <section aria-label="Totals" className={ui.card + ' flex flex-col gap-2'}>
          <p className={ui.muted}>Spent so far</p>
          <p className="font-serif text-3xl font-semibold tabular-nums">
            {formatINR(Math.max(0, totals.actualPaise))}
          </p>
          {totals.budgetPaise !== null && totals.remainingPaise !== null && (
            <>
              <div
                role="progressbar"
                aria-label="Budget used"
                aria-valuenow={Math.min(100, totals.percentUsed ?? 0)}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
              >
                <div
                  className={'h-full ' + (totals.remainingPaise < 0 ? 'bg-red-600' : 'bg-teal-700')}
                  style={{ width: `${Math.min(100, totals.percentUsed ?? 0)}%` }}
                />
              </div>
              <p className="text-sm">
                {totals.remainingPaise >= 0
                  ? `${formatINR(totals.remainingPaise)} left of ${formatINR(totals.budgetPaise)}`
                  : `${formatINR(-totals.remainingPaise)} over the ${formatINR(totals.budgetPaise)} budget`}
              </p>
            </>
          )}
          {totals.committedPaise > 0 && (
            <p className={ui.muted}>
              Agreed {formatINR(totals.committedPaise)} in all,{' '}
              {formatINR(Math.max(0, totals.toPayPaise))} still to pay.
            </p>
          )}
          {totals.unstagedPaise > 0 && project.stages.length > 0 && (
            <p className={ui.muted}>{formatINR(totals.unstagedPaise)} is not in any stage.</p>
          )}
          <Link
            href={`/add?project=${project.id}`}
            className={ui.primary + ' flex items-center justify-center'}
          >
            Add spending
          </Link>
        </section>
      )}

      <Link
        href={`/projects/${project.id}/group`}
        className={ui.secondary + ' flex items-center justify-center'}
      >
        {project.group ? 'Open shared costs' : 'Split costs with others'}
      </Link>

      {totals && <StageTable project={project} rows={totals} />}

      {totals && totals.byCategory.length > 0 && (
        <section aria-label="By category">
          <h2 className="mb-1 font-medium">By category</h2>
          <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {totals.byCategory.map((c) => (
              <li
                key={c.categoryId ?? 'none'}
                className="flex min-h-12 items-center justify-between px-4"
              >
                <span>{(c.categoryId && names.get(c.categoryId)) || 'No category'}</span>
                <span className="tabular-nums">{formatINR(Math.max(0, c.amountPaise))}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Spending">
        <h2 className="mb-1 font-medium">Spending</h2>
        {!view ? (
          <Loading />
        ) : view.transactions.length === 0 ? (
          <p className={ui.muted}>Nothing tagged to this project yet.</p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {view.transactions.map((t) => (
              <li key={t.id}>
                <Link
                  href={`/transactions/${t.id}`}
                  className="flex min-h-14 items-center justify-between gap-3 px-4 py-2"
                >
                  <span>
                    <span className="block font-medium">{t.merchant ?? t.note ?? 'Payment'}</span>
                    <span className={ui.muted}>
                      {day(t.occurredAt)}
                      {t.projectStage ? ` · ${t.projectStage}` : ''}
                    </span>
                  </span>
                  <span className="tabular-nums">
                    {t.type === 'EXPENSE' ? '' : '−'}
                    {formatINR(t.amountPaise)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Project settings" className={ui.card}>
        <h2 className="mb-3 font-medium">Settings</h2>
        <form onSubmit={saveDetails} className="flex flex-col gap-3" noValidate>
          <label className={ui.label}>
            Name
            <input name="name" defaultValue={project.name} className={ui.input} />
          </label>
          <label className={ui.label}>
            Total budget (₹)
            <input
              name="budget"
              inputMode="decimal"
              defaultValue={plain(project.budgetPaise)}
              className={ui.input}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className={ui.label}>
              Starts
              <input
                name="start"
                type="date"
                defaultValue={project.startDate ?? ''}
                className={ui.input}
              />
            </label>
            <label className={ui.label}>
              Ends
              <input
                name="end"
                type="date"
                defaultValue={project.endDate ?? ''}
                className={ui.input}
              />
            </label>
          </div>
          <label className="flex min-h-11 items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="auto"
              defaultChecked={project.autoTagByDate}
              className="mt-1 h-5 w-5"
            />
            <span>Tag spending inside these dates automatically</span>
          </label>
          <label className="flex min-h-11 items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="counts"
              defaultChecked={project.countsTowardBudget}
              className="mt-1 h-5 w-5"
            />
            <span>Count it in my monthly spending room</span>
          </label>
          <label className={ui.label}>
            Note
            <input name="note" defaultValue={project.note ?? ''} className={ui.input} />
          </label>
          <button type="submit" className={ui.primary}>
            Save
          </button>
          {saved && (
            <p role="status" className={ui.muted}>
              Saved.
            </p>
          )}
          {error && (
            <p role="alert" className={ui.error}>
              {error}
            </p>
          )}
        </form>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            className={ui.secondary + ' flex-1'}
            onClick={() =>
              void attempt(
                () =>
                  updateProject(project.id, {
                    status: project.status === 'ACTIVE' ? 'CLOSED' : 'ACTIVE',
                  }),
                'Could not change the project.',
              )
            }
          >
            {project.status === 'ACTIVE' ? 'Close project' : 'Reopen project'}
          </button>
          <button
            type="button"
            className={ui.danger + ' flex-1'}
            onClick={() => {
              if (
                !window.confirm(
                  `Delete "${project.name}"? Its spending stays, just without the tag.`,
                )
              )
                return;
              void attempt(async () => {
                await deleteProject(project.id);
                router.replace('/projects');
              }, 'Could not delete the project.');
            }}
          >
            Delete
          </button>
        </div>
      </section>
    </main>
  );
}
