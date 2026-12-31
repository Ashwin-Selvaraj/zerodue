import { z } from 'zod';

export const emailSchema = z.string().trim().toLowerCase().email().max(254);

export const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128, 'Use at most 128 characters');

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: z.string().trim().min(1).max(80).optional(),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const userSettingsSchema = z.object({
  interestRounding: z.enum(['ROUND_HALF_UP_RUPEE', 'CARRY_PAISE']),
  storeRawSms: z.boolean(),
  smsSenderAllowList: z.array(z.string().min(1).max(40)).max(50),
  dedupeWindowMins: z.number().int().min(1).max(120),
  cashBufferPaise: z.number().int().min(0),
  forecastMonths: z.number().int().min(1).max(36),
  /** Savings plan: what you expect each cycle, the target, and what is already set aside. */
  monthlyIncomePaise: z.number().int().min(0).max(2_147_483_647).nullable(),
  savingsTargetPaise: z.number().int().min(0).max(2_147_483_647).nullable(),
  savingsSavedPaise: z.number().int().min(0).max(2_147_483_647),
  /** The month the target must be reached by, YYYY-MM. */
  savingsDeadlineMonth: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .nullable(),
  /** The day the spending cycle starts: 1 for the calendar month, or the salary day. */
  cycleStartDay: z.number().int().min(1).max(31),
  alertSensitivity: z.enum(['OFF', 'RELAXED', 'BALANCED', 'EARLY']),
  /** Warn on every payment once the spending room is nearly used, not just at the thresholds. */
  alertEveryPayment: z.boolean(),
});
export type UserSettingsDto = z.infer<typeof userSettingsSchema>;

export const updateUserSettingsSchema = userSettingsSchema.partial();
export type UpdateUserSettingsInput = z.infer<typeof updateUserSettingsSchema>;

export const userSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string().nullable(),
  timezone: z.string(),
});
export type UserDto = z.infer<typeof userSchema>;

export const meResponseSchema = z.object({ user: userSchema, settings: userSettingsSchema });
export type MeResponse = z.infer<typeof meResponseSchema>;

export const authResponseSchema = z.object({ accessToken: z.string(), user: userSchema });
export type AuthResponse = z.infer<typeof authResponseSchema>;
