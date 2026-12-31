'use client';

import {
  projectTotals,
  type ProjectDto,
  type ProjectInput,
  type ProjectSpend,
  type ProjectTotals,
  type TransactionDto,
} from '@zerodue/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { getDb } from './db';
import { deleteRecord, saveRecord } from './repo';

export function useProjects(): ProjectDto[] | undefined {
  return useLiveQuery(
    async () =>
      (await getDb().projects.toArray())
        .filter((p) => !p.deletedAt)
        .sort((a, b) =>
          a.status === b.status ? a.name.localeCompare(b.name) : a.status === 'ACTIVE' ? -1 : 1,
        ),
    [],
  );
}

export function useProject(id: string): ProjectDto | null | undefined {
  return useLiveQuery(async () => {
    const found = await getDb().projects.get(id);
    return found && !found.deletedAt ? found : null;
  }, [id]);
}

/** What counts as spend on a project: expenses add, income tagged to it (a refund) takes away. */
export function spendOf(transactions: TransactionDto[]): ProjectSpend[] {
  return transactions
    .filter((t) => !t.deletedAt && t.status !== 'IGNORED' && t.type !== 'TRANSFER')
    .map((t) => ({
      amountPaise: t.type === 'EXPENSE' ? t.amountPaise : -t.amountPaise,
      stage: t.projectStage ?? null,
      categoryId: t.categoryId ?? null,
    }));
}

export interface ProjectView {
  transactions: TransactionDto[];
  totals: ProjectTotals;
}

/** A project's transactions (newest first) and what they add up to, live. */
export function useProjectView(project: ProjectDto | null | undefined): ProjectView | undefined {
  return useLiveQuery(async () => {
    if (!project) return undefined;
    const rows = (await getDb().transactions.where('projectId').equals(project.id).toArray())
      .filter((t) => !t.deletedAt)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    return { transactions: rows, totals: projectTotals(project, spendOf(rows)) };
  }, [project]);
}

/** Totals for every project, for the list. */
export function useProjectTotals(): Map<string, ProjectTotals> | undefined {
  return useLiveQuery(async () => {
    const db = getDb();
    const [projects, transactions] = await Promise.all([
      db.projects.toArray(),
      db.transactions.toArray(),
    ]);
    const byProject = new Map<string, TransactionDto[]>();
    for (const t of transactions) {
      if (!t.projectId) continue;
      byProject.set(t.projectId, [...(byProject.get(t.projectId) ?? []), t]);
    }
    return new Map(
      projects.map((p) => [p.id, projectTotals(p, spendOf(byProject.get(p.id) ?? []))] as const),
    );
  }, []);
}

type ProjectData = Omit<ProjectInput, 'id'>;

export async function createProject(input: ProjectData): Promise<ProjectDto> {
  return (await saveRecord('project', { ...input })) as unknown as ProjectDto;
}

export async function updateProject(id: string, patch: Partial<ProjectData>): Promise<void> {
  await saveRecord('project', { id, ...patch });
}

/** Deletes the project and takes its tag off the transactions, which stay where they are. */
export async function deleteProject(id: string): Promise<void> {
  const tagged = await getDb().transactions.where('projectId').equals(id).toArray();
  for (const t of tagged)
    await saveRecord('transaction', { id: t.id, projectId: null, projectStage: null });
  await deleteRecord('project', id);
}
