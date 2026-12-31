import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb, resetDbForTests } from './db';
import { resetDeviceIdCacheForTests } from './device';
import { createProject, deleteProject, spendOf, updateProject } from './projects';
import { addTransaction, updateTransaction } from './repo';

let n = 0;
const ACCOUNT = '11111111-1111-4111-8111-111111111111';
const NOW = '2026-11-05T10:00:00.000Z';
const meta = {
  version: 1,
  createdAt: NOW,
  updatedAt: NOW,
  editedAt: NOW,
  deletedAt: null,
  lastDeviceId: null,
};

const base = {
  kind: 'PURCHASE' as const,
  status: 'ACTIVE' as const,
  budgetPaise: null,
  startDate: null,
  endDate: null,
  autoTagByDate: false,
  countsTowardBudget: false,
  stages: [],
  note: null,
};
const pay = (over: Record<string, unknown> = {}) => ({
  type: 'EXPENSE' as const,
  amountPaise: 50_000,
  accountId: ACCOUNT,
  occurredAt: '2027-03-12T12:00:00+05:30',
  ...over,
});

beforeEach(async () => {
  resetDbForTests(`projects-${++n}`);
  resetDeviceIdCacheForTests();
  await getDb().accounts.put({
    id: ACCOUNT,
    name: 'Cash',
    type: 'CASH',
    balancePaise: 0,
    archived: false,
    ...meta,
  } as never);
});

describe('projects', () => {
  it('are created and changed through the same outbox as everything else', async () => {
    const project = await createProject({ ...base, name: 'New home', kind: 'BUILD' });
    await updateProject(project.id, {
      budgetPaise: 9_000_000,
      stages: [{ name: 'Foundation', budgetPaise: 800_000 }],
    });
    const stored = (await getDb().projects.get(project.id))!;
    expect(stored).toMatchObject({
      name: 'New home',
      budgetPaise: 9_000_000,
      stages: [{ name: 'Foundation', budgetPaise: 800_000 }],
    });
    const ops = await getDb().outbox.toArray();
    expect(ops.map((o) => o.entity)).toEqual(['project']);
  });

  it('tag spending by choice, with a stage, and count refunds as negative spend', async () => {
    const project = await createProject({ ...base, name: 'Car' });
    const tagged = await addTransaction(pay({ projectId: project.id, projectStage: 'Fuel' }));
    expect(tagged).toMatchObject({ projectId: project.id, projectStage: 'Fuel' });
    await addTransaction(pay({ type: 'INCOME', amountPaise: 10_000, projectId: project.id }));
    const rows = await getDb().transactions.where('projectId').equals(project.id).toArray();
    expect(rows).toHaveLength(2);
    expect(
      spendOf(rows)
        .map((s) => s.amountPaise)
        .sort((a, b) => a - b),
    ).toEqual([-10_000, 50_000]);
  });

  it('tag a new expense by date when exactly one trip is tagging automatically', async () => {
    const goa = await createProject({
      ...base,
      name: 'Goa',
      kind: 'TRIP',
      startDate: '2027-03-10',
      endDate: '2027-03-15',
      autoTagByDate: true,
    });
    expect(await addTransaction(pay())).toMatchObject({ projectId: goa.id });
    // outside the dates, an income, or a deliberate "none" stay untagged
    expect(
      (await addTransaction(pay({ occurredAt: '2027-03-20T12:00:00+05:30' }))).projectId,
    ).toBeUndefined();
    expect((await addTransaction(pay({ type: 'INCOME' }))).projectId).toBeUndefined();
    expect((await addTransaction(pay({ projectId: null }))).projectId).toBeNull();
    // a second overlapping trip means no automatic answer
    await createProject({
      ...base,
      name: 'Work',
      kind: 'TRIP',
      startDate: '2027-03-11',
      endDate: '2027-03-12',
      autoTagByDate: true,
    });
    expect((await addTransaction(pay())).projectId).toBeUndefined();
  });

  it('take their tag off the spending when deleted, leaving the spending itself', async () => {
    const project = await createProject({ ...base, name: 'Old' });
    const txn = await addTransaction(pay({ projectId: project.id, projectStage: 'x' }));
    await deleteProject(project.id);
    expect(await getDb().projects.get(project.id)).toBeUndefined();
    expect(await getDb().transactions.get(txn.id as string)).toMatchObject({
      projectId: null,
      projectStage: null,
    });
  });

  it('can be set on an existing payment, with the one-off flag', async () => {
    const project = await createProject({ ...base, name: 'Car' });
    const txn = await addTransaction(pay());
    const moved = await updateTransaction(txn.id as string, {
      projectId: project.id,
      oneOff: true,
    });
    expect(moved).toMatchObject({ projectId: project.id, oneOff: true });
  });

  it('ignores transfers and ignored payments when adding up spend', () => {
    const rows = [
      { type: 'EXPENSE', status: 'POSTED', amountPaise: 100, deletedAt: null },
      { type: 'TRANSFER', status: 'POSTED', amountPaise: 999, deletedAt: null },
      { type: 'EXPENSE', status: 'IGNORED', amountPaise: 888, deletedAt: null },
      { type: 'EXPENSE', status: 'POSTED', amountPaise: 777, deletedAt: NOW },
    ];
    expect(spendOf(rows as never).map((s) => s.amountPaise)).toEqual([100]);
  });
});
