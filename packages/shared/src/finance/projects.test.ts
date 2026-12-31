import { describe, expect, it } from 'vitest';
import { projectInputSchema } from '../dto/projects';
import { PROJECT_TEMPLATES, projectForDate, projectTotals } from './projects';

const stages = [
  { name: 'Foundation', budgetPaise: 500_000, committedPaise: 450_000 },
  { name: 'Structure', budgetPaise: 1_000_000, committedPaise: null },
  { name: 'Painting' },
];

describe('projectTotals', () => {
  it('adds up spending against the budget, by stage and by category', () => {
    const totals = projectTotals({ budgetPaise: 2_000_000, stages }, [
      { amountPaise: 300_000, stage: 'Foundation', categoryId: 'cement' },
      { amountPaise: 200_000, stage: 'Foundation', categoryId: 'labour' },
      { amountPaise: 400_000, stage: 'Structure', categoryId: 'cement' },
      { amountPaise: 50_000, stage: 'Gone', categoryId: null },
      { amountPaise: 10_000 },
      { amountPaise: -20_000, stage: 'Structure', categoryId: 'cement' }, // a refund
    ]);
    expect(totals).toMatchObject({
      actualPaise: 940_000,
      budgetPaise: 2_000_000,
      remainingPaise: 1_060_000,
      percentUsed: 47,
      committedPaise: 450_000,
      unstagedPaise: 60_000, // the unlisted stage plus the untagged one
    });
    expect(totals.stages.map((s) => [s.name, s.actualPaise, s.projectedPaise])).toEqual([
      ['Foundation', 500_000, 500_000],
      ['Structure', 380_000, 1_000_000],
      ['Painting', 0, 0],
    ]);
    // agreed 4,50,000 on foundation and 5,00,000 paid: nothing is left to pay on it
    expect(totals.toPayPaise).toBe(0);
    expect(totals.byCategory[0]).toEqual({ categoryId: 'cement', amountPaise: 680_000 });
  });

  it('shows what is still to pay on agreed amounts and when spending passes the budget', () => {
    const totals = projectTotals(
      {
        budgetPaise: 500_000,
        stages: [{ name: 'A', budgetPaise: 100_000, committedPaise: 300_000 }],
      },
      [
        { amountPaise: 100_000, stage: 'A' },
        { amountPaise: 450_000, stage: 'B' },
      ],
    );
    expect(totals.toPayPaise).toBe(200_000);
    expect(totals.remainingPaise).toBe(-50_000);
    expect(totals.percentUsed).toBe(110);
    expect(totals.stages[0]!.projectedPaise).toBe(300_000);
  });

  it('has no remaining amount without a budget', () => {
    expect(
      projectTotals({ budgetPaise: null, stages: [] }, [{ amountPaise: 5_000 }]),
    ).toMatchObject({
      remainingPaise: null,
      percentUsed: null,
    });
    expect(projectTotals({ budgetPaise: 0, stages: [] }, []).percentUsed).toBeNull();
  });
});

describe('projectForDate', () => {
  const trip = (id: string, startDate: string, endDate: string, over = {}) => ({
    id,
    status: 'ACTIVE' as const,
    autoTagByDate: true,
    startDate,
    endDate,
    ...over,
  });

  it('picks the one active auto-tagging project that covers the date', () => {
    const projects = [
      trip('goa', '2027-03-10', '2027-03-15'),
      trip('old', '2026-01-01', '2026-01-05', { status: 'CLOSED' }),
    ];
    expect(projectForDate(projects, '2027-03-10')).toBe('goa');
    expect(projectForDate(projects, '2027-03-15')).toBe('goa');
    expect(projectForDate(projects, '2027-03-16')).toBeNull();
    expect(projectForDate(projects, '2026-01-02')).toBeNull();
  });

  it('does not guess when trips overlap, or when a project does not auto-tag', () => {
    expect(
      projectForDate(
        [trip('a', '2027-03-10', '2027-03-15'), trip('b', '2027-03-12', '2027-03-20')],
        '2027-03-13',
      ),
    ).toBeNull();
    expect(
      projectForDate(
        [trip('a', '2027-03-10', '2027-03-15', { autoTagByDate: false })],
        '2027-03-13',
      ),
    ).toBeNull();
    expect(
      projectForDate([trip('a', '2027-03-10', '2027-03-15', { startDate: null })], '2027-03-13'),
    ).toBeNull();
  });
});

describe('projectInputSchema', () => {
  it('fills in the defaults and checks the dates', () => {
    expect(projectInputSchema.parse({ name: 'Car' })).toMatchObject({
      kind: 'PURCHASE',
      status: 'ACTIVE',
      autoTagByDate: false,
      countsTowardBudget: false,
      stages: [],
    });
    expect(
      projectInputSchema.safeParse({ name: 'Goa', startDate: '2027-03-10', endDate: '2027-03-01' })
        .success,
    ).toBe(false);
    expect(projectInputSchema.safeParse({ name: 'Goa', autoTagByDate: true }).success).toBe(false);
    expect(
      projectInputSchema.safeParse({
        name: 'Goa',
        autoTagByDate: true,
        startDate: '2027-03-10',
        endDate: '2027-03-15',
      }).success,
    ).toBe(true);
  });
});

describe('PROJECT_TEMPLATES', () => {
  it('offers named stages for a home, a car and a trip', () => {
    expect(PROJECT_TEMPLATES.map((t) => t.kind)).toEqual(['BUILD', 'PURCHASE', 'TRIP']);
    for (const template of PROJECT_TEMPLATES) {
      expect(new Set(template.stages).size).toBe(template.stages.length);
      expect(template.stages.length).toBeGreaterThan(3);
    }
  });
});
