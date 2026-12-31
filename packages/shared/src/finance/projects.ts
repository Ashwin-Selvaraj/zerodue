/**
 * Project totals: what has been spent against a project's budget, overall and by stage.
 * Money is integer paise; dates are `YYYY-MM-DD` (IST calendar dates).
 */

import type { ProjectDto, ProjectStage } from '../dto/projects';

export interface ProjectSpend {
  /** Positive for money out, negative for a refund. */
  amountPaise: number;
  stage?: string | null;
  categoryId?: string | null;
}

export interface StageRow {
  name: string;
  budgetPaise: number | null;
  committedPaise: number | null;
  actualPaise: number;
  /** The most it is expected to cost: the largest of budget, agreed amount and spent so far. */
  projectedPaise: number;
}

export interface ProjectTotals {
  actualPaise: number;
  budgetPaise: number | null;
  /** Budget minus spent; negative when over. Null without a budget. */
  remainingPaise: number | null;
  percentUsed: number | null;
  committedPaise: number;
  /** Agreed amounts not paid yet. */
  toPayPaise: number;
  stages: StageRow[];
  /** Spend that has no stage, or a stage that is not listed. */
  unstagedPaise: number;
  byCategory: { categoryId: string | null; amountPaise: number }[];
}

export function projectTotals(
  project: Pick<ProjectDto, 'budgetPaise' | 'stages'>,
  spends: ProjectSpend[],
): ProjectTotals {
  const byStage = new Map<string, number>();
  const byCategory = new Map<string | null, number>();
  let actualPaise = 0;
  for (const spend of spends) {
    actualPaise += spend.amountPaise;
    byCategory.set(
      spend.categoryId ?? null,
      (byCategory.get(spend.categoryId ?? null) ?? 0) + spend.amountPaise,
    );
    if (spend.stage) byStage.set(spend.stage, (byStage.get(spend.stage) ?? 0) + spend.amountPaise);
  }

  const stages: StageRow[] = project.stages.map((stage: ProjectStage) => {
    const budgetPaise = stage.budgetPaise ?? null;
    const committedPaise = stage.committedPaise ?? null;
    const stageActual = byStage.get(stage.name) ?? 0;
    return {
      name: stage.name,
      budgetPaise,
      committedPaise,
      actualPaise: stageActual,
      projectedPaise: Math.max(budgetPaise ?? 0, committedPaise ?? 0, stageActual),
    };
  });
  const staged = stages.reduce((sum, s) => sum + s.actualPaise, 0);
  const committedPaise = stages.reduce((sum, s) => sum + (s.committedPaise ?? 0), 0);
  const stagedPaid = stages.reduce(
    (sum, s) => sum + Math.min(s.actualPaise, s.committedPaise ?? 0),
    0,
  );

  const budget = project.budgetPaise ?? null;
  return {
    actualPaise,
    budgetPaise: budget,
    remainingPaise: budget === null ? null : budget - actualPaise,
    percentUsed: budget === null || budget === 0 ? null : Math.floor((actualPaise * 100) / budget),
    committedPaise,
    toPayPaise: committedPaise - stagedPaid,
    stages,
    unstagedPaise: actualPaise - staged,
    byCategory: [...byCategory]
      .map(([categoryId, amountPaise]) => ({ categoryId, amountPaise }))
      .sort((a, b) => b.amountPaise - a.amountPaise),
  };
}

/**
 * The project a new expense on `date` belongs to by its dates, or null. Only one active project
 * that auto-tags and covers the date counts; if two overlap the person has to choose.
 */
export function projectForDate(
  projects: Pick<ProjectDto, 'id' | 'status' | 'autoTagByDate' | 'startDate' | 'endDate'>[],
  date: string,
): string | null {
  const matches = projects.filter(
    (p) =>
      p.status === 'ACTIVE' &&
      p.autoTagByDate &&
      p.startDate &&
      p.endDate &&
      date >= p.startDate &&
      date <= p.endDate,
  );
  return matches.length === 1 ? matches[0]!.id : null;
}

export interface ProjectTemplate {
  kind: 'PURCHASE' | 'BUILD' | 'TRIP';
  label: string;
  /** Typical stages, in the order work happens. Budgets are left for the person to fill in. */
  stages: string[];
}

/**
 * Starting points, not advice: typical stages of a house build in India and costs of owning a car.
 * Land, stamp duty and registration are tracked as their own stage because they sit outside the
 * construction estimate.
 */
export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    kind: 'BUILD',
    label: 'Build a home',
    stages: [
      'Land, stamp duty and registration',
      'Design, approvals and soil test',
      'Foundation',
      'Structure (RCC)',
      'Masonry and plastering',
      'Plumbing',
      'Electrical',
      'Flooring and tiles',
      'Doors and windows',
      'Painting',
      'Kitchen and wardrobes',
      'Interiors and furniture',
      'Boundary wall, driveway and utilities',
      'Contingency',
    ],
  },
  {
    kind: 'PURCHASE',
    label: 'Buy a car',
    stages: [
      'Ex-showroom price',
      'Road tax and registration',
      'Insurance',
      'Accessories',
      'Loan interest and fees',
      'Fuel',
      'Service and repairs',
      'Tyres',
      'FASTag and tolls',
      'Parking and fines',
    ],
  },
  {
    kind: 'TRIP',
    label: 'Plan a trip',
    stages: ['Travel', 'Stay', 'Food', 'Local transport', 'Activities', 'Shopping'],
  },
];
