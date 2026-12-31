import { z } from 'zod';
import { dateOnlySchema, paiseSchema, syncMetaSchema, uuidSchema } from './records';

/**
 * Projects: a car, a home build, a trip. A project collects the transactions tagged to it and shows
 * what has been spent against a budget, overall and by stage. Same conventions as `records.ts`.
 */

const idField = { id: uuidSchema.optional() };

export const projectKinds = ['TRIP', 'PURCHASE', 'BUILD', 'OTHER'] as const;
export const projectStatuses = ['ACTIVE', 'CLOSED'] as const;

export const projectStageSchema = z.object({
  name: z.string().trim().min(1).max(60),
  /** What you plan to spend on this stage. */
  budgetPaise: paiseSchema.nullish(),
  /** What you have agreed to pay (a quote or contract), whether or not it is paid yet. */
  committedPaise: paiseSchema.nullish(),
});
export type ProjectStage = z.infer<typeof projectStageSchema>;

export const splitModes = ['EQUAL', 'SHARES', 'PERCENT', 'EXACT'] as const;
export const settlementMethods = ['UPI', 'CASH', 'OTHER'] as const;

/** A person on the trip. Only the owner has the app; everyone else is just a name. */
export const groupParticipantSchema = z.object({
  id: uuidSchema,
  name: z.string().trim().min(1).max(60),
  isOwner: z.boolean().optional(),
  /** Their UPI id, kept only on this account, to put in a payment request. */
  vpa: z.string().trim().max(100).nullish(),
});
export type GroupParticipant = z.infer<typeof groupParticipantSchema>;

/**
 * One shared expense. `shares` holds one weight per person included: 1 each for an equal split,
 * whole shares, basis points (10000 = 100%) for percentages, or the amount in paise for exact amounts.
 */
export const groupExpenseSchema = z.object({
  id: uuidSchema,
  date: dateOnlySchema,
  title: z.string().trim().min(1).max(100),
  totalPaise: z.number().int().min(1).max(2_147_483_647),
  payers: z
    .array(z.object({ participantId: uuidSchema, paidPaise: z.number().int().min(1) }))
    .min(1)
    .max(30),
  splitMode: z.enum(splitModes),
  shares: z.array(z.object({ participantId: uuidSchema, weight: z.number().int().min(0) })).max(30),
  /** The captured payment (an SMS or a manual entry) this expense was made from, if any. */
  linkedTransactionId: uuidSchema.nullish(),
  note: z.string().max(300).nullish(),
  deletedAt: z.string().nullish(),
});
export type GroupExpense = z.infer<typeof groupExpenseSchema>;

/** Money paid between people to settle up. Never edited: a mistake is voided and entered again. */
export const groupSettlementSchema = z.object({
  id: uuidSchema,
  date: dateOnlySchema,
  fromId: uuidSchema,
  toId: uuidSchema,
  amountPaise: z.number().int().min(1).max(2_147_483_647),
  method: z.enum(settlementMethods),
  note: z.string().max(200).nullish(),
  voidedAt: z.string().nullish(),
});
export type GroupSettlement = z.infer<typeof groupSettlementSchema>;

export const projectGroupSchema = z.object({
  participants: z.array(groupParticipantSchema).min(1).max(30),
  expenses: z.array(groupExpenseSchema).max(1000),
  settlements: z.array(groupSettlementSchema).max(500),
});
export type ProjectGroup = z.infer<typeof projectGroupSchema>;

function checkDates(
  value: { startDate?: string | null; endDate?: string | null; autoTagByDate?: boolean },
  ctx: z.RefinementCtx,
): void {
  if (value.startDate && value.endDate && value.endDate < value.startDate) {
    ctx.addIssue({
      code: 'custom',
      path: ['endDate'],
      message: 'The end date is before the start date',
    });
  }
  if (value.autoTagByDate && !(value.startDate && value.endDate)) {
    ctx.addIssue({
      code: 'custom',
      path: ['autoTagByDate'],
      message: 'Automatic tagging needs a start and an end date',
    });
  }
}

const projectFields = z.object({
  ...idField,
  name: z.string().trim().min(1).max(80),
  kind: z.enum(projectKinds).default('PURCHASE'),
  status: z.enum(projectStatuses).default('ACTIVE'),
  budgetPaise: paiseSchema.nullish(),
  startDate: dateOnlySchema.nullish(),
  endDate: dateOnlySchema.nullish(),
  /** Tag every new expense inside the dates to this project (for trips). */
  autoTagByDate: z.boolean().default(false),
  /** Whether this project's spending also counts against the monthly spending room. */
  countsTowardBudget: z.boolean().default(false),
  stages: z.array(projectStageSchema).max(40).default([]),
  note: z.string().max(500).nullish(),
  /** Set when the costs are shared with other people: who is on the trip and who paid for what. */
  group: projectGroupSchema.nullish(),
});

export const projectInputSchema = projectFields.superRefine(checkDates);
export const projectSchema = projectFields
  .required({
    kind: true,
    status: true,
    autoTagByDate: true,
    countsTowardBudget: true,
    stages: true,
  })
  .extend({ id: uuidSchema })
  .merge(syncMetaSchema.omit({ id: true }));
export type ProjectInput = z.infer<typeof projectInputSchema>;
export type ProjectDto = z.infer<typeof projectSchema>;
export const projectPatchSchema = projectFields.omit({ id: true }).partial();
