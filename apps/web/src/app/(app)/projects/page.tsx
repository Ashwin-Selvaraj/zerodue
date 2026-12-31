'use client';

import { PROJECT_TEMPLATES, formatINR, type ProjectDto } from '@zerodue/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ui } from '@/components/ui';
import { typedToPaise } from '@/lib/amount';
import { messageFor } from '@/lib/errors';
import { createProject, useProjects, useProjectTotals } from '@/lib/projects';
import { Loading } from '@/components/loading';

const KIND_LABEL: Record<ProjectDto['kind'], string> = {
  TRIP: 'Trip',
  PURCHASE: 'Purchase',
  BUILD: 'Build',
  OTHER: 'Other',
};

export default function ProjectsPage() {
  const projects = useProjects();
  const totals = useProjectTotals();
  const router = useRouter();
  const [template, setTemplate] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') ?? '').trim();
    if (!name) return setError('Give the project a name.');
    const chosen = PROJECT_TEMPLATES.find((t) => t.label === template);
    const kind = (chosen?.kind ?? String(form.get('kind'))) as ProjectDto['kind'];
    const startDate = String(form.get('start') ?? '');
    const endDate = String(form.get('end') ?? '');
    const budget = typedToPaise(String(form.get('budget') ?? '').replace(/[,₹\s]/g, ''));
    const auto = form.get('auto') === 'on';
    if (auto && !(startDate && endDate)) {
      return setError('Automatic tagging needs a start and an end date.');
    }
    if (startDate && endDate && endDate < startDate) {
      return setError('The end date is before the start date.');
    }
    try {
      const made = await createProject({
        name,
        kind,
        status: 'ACTIVE',
        budgetPaise: budget > 0 ? budget : null,
        startDate: startDate || null,
        endDate: endDate || null,
        autoTagByDate: auto,
        countsTowardBudget: form.get('counts') === 'on',
        stages: (chosen?.stages ?? []).map((stageName) => ({ name: stageName })),
        note: null,
      });
      setError(null);
      router.push(`/projects/${made.id}`);
    } catch (e) {
      setError(messageFor(e, 'Could not create the project.'));
    }
  }

  return (
    <main className={ui.page}>
      <header className="flex items-center justify-between">
        <h1 className={ui.title}>Projects</h1>
        <Link href="/more" className={ui.link + ' min-h-12'}>
          Back
        </Link>
      </header>
      <p className={ui.muted}>
        Collect everything you spend on a car, building a home or a trip in one place, with a
        budget. Tag a payment to a project when you add it or from your Inbox. Cash payments you add
        by hand count the same.
      </p>

      {projects === undefined ? (
        <Loading />
      ) : projects.length === 0 ? (
        <p className={ui.card}>No projects yet. Make your first one below.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {projects.map((p) => {
            const t = totals?.get(p.id);
            return (
              <li key={p.id}>
                <Link href={`/projects/${p.id}`} className={ui.card + ' flex flex-col gap-1'}>
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-medium">{p.name}</span>
                    <span className={ui.muted}>
                      {KIND_LABEL[p.kind]}
                      {p.status === 'CLOSED' ? ' · closed' : ''}
                    </span>
                  </span>
                  <span className="text-lg font-semibold tabular-nums">
                    {formatINR(Math.max(0, t?.actualPaise ?? 0))}
                    {t?.budgetPaise ? (
                      <span className={ui.muted + ' font-normal'}>
                        {' '}
                        of {formatINR(t.budgetPaise)}
                      </span>
                    ) : null}
                  </span>
                  {t?.percentUsed != null && (
                    <span
                      className={
                        t.percentUsed > 100 ? 'text-sm text-red-700 dark:text-red-300' : ui.muted
                      }
                    >
                      {t.percentUsed}% of budget used
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <section aria-label="New project" className={ui.card}>
        <h2 className="mb-3 font-medium">New project</h2>
        <form onSubmit={create} className="flex flex-col gap-3" noValidate>
          <label className={ui.label}>
            Start from
            <select
              className={ui.input}
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
            >
              <option value="">A blank project</option>
              {PROJECT_TEMPLATES.map((t) => (
                <option key={t.label} value={t.label}>
                  {t.label} ({t.stages.length} stages)
                </option>
              ))}
            </select>
          </label>
          <label className={ui.label}>
            Name
            <input name="name" className={ui.input} placeholder="New home" />
          </label>
          {!template && (
            <label className={ui.label}>
              Kind
              <select name="kind" className={ui.input} defaultValue="PURCHASE">
                {Object.entries(KIND_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className={ui.label}>
            Total budget (₹, optional)
            <input name="budget" inputMode="decimal" className={ui.input} placeholder="0" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className={ui.label}>
              Starts
              <input name="start" type="date" className={ui.input} />
            </label>
            <label className={ui.label}>
              Ends
              <input name="end" type="date" className={ui.input} />
            </label>
          </div>
          <label className="flex min-h-11 items-start gap-2 text-sm">
            <input type="checkbox" name="auto" className="mt-1 h-5 w-5" />
            <span>
              Tag spending inside these dates automatically
              <span className={ui.muted + ' block'}>
                For trips. If two such projects overlap, it asks you instead of guessing.
              </span>
            </span>
          </label>
          <label className="flex min-h-11 items-start gap-2 text-sm">
            <input type="checkbox" name="counts" className="mt-1 h-5 w-5" />
            <span>
              Count it in my monthly spending room
              <span className={ui.muted + ' block'}>
                Off for a car or a home build, so one big purchase does not wreck your month.
              </span>
            </span>
          </label>
          <button type="submit" className={ui.primary}>
            Create project
          </button>
          {error && (
            <p role="alert" className={ui.error}>
              {error}
            </p>
          )}
        </form>
      </section>
    </main>
  );
}
