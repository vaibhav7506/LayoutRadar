import { z } from 'zod';

import { failureRangeSchema, failureTypeSchema } from './issue';
import { elementFingerprintSchema } from './snapshot';
import { scanSessionIdSchema } from './scan';

export const verificationIdSchema = z.string().uuid();
export const verificationStatusSchema = z.enum([
  'fixed',
  'improved',
  'still-failing',
  'regressed',
  'changed',
]);

export const compactFailureRangeSchema = failureRangeSchema.pick({
  startWidth: true,
  endWidth: true,
  firstFailingWidth: true,
  lastWorkingWidth: true,
});

export const verificationTargetSchema = z.object({
  verificationId: verificationIdSchema,
  scanSessionId: scanSessionIdSchema,
  groupKey: z.string().min(1).max(1_500),
  sourceUrl: z.string().url().max(4_096),
  type: failureTypeSchema,
  element: elementFingerprintSchema,
  originalRanges: z.array(compactFailureRangeSchema).min(1).max(100),
  originalAmount: z.number().finite().nonnegative().optional(),
  viewportHeight: z.number().int().min(320).max(10_000),
  freezeMotion: z.boolean(),
  waitForFonts: z.boolean(),
  buffer: z.number().int().min(4).max(64),
});

export const verificationProgressSchema = z.object({
  verificationId: verificationIdSchema,
  groupKey: z.string().min(1).max(1_500),
  currentWidth: z.number().int().nonnegative(),
  testedWidthCount: z.number().int().nonnegative(),
  percentage: z.number().min(0).max(100),
});

export const verificationResultSchema = z.object({
  verificationId: verificationIdSchema,
  scanSessionId: scanSessionIdSchema,
  groupKey: z.string().min(1).max(1_500),
  status: verificationStatusSchema,
  verificationMinimumWidth: z.number().int().nonnegative(),
  verificationMaximumWidth: z.number().int().nonnegative(),
  testedWidthCount: z.number().int().positive(),
  beforeRanges: z.array(compactFailureRangeSchema).max(100),
  afterRanges: z.array(compactFailureRangeSchema).max(100),
  beforeAmount: z.number().finite().nonnegative().optional(),
  afterAmount: z.number().finite().nonnegative().optional(),
  completedAt: z.string().datetime(),
  evidence: z.array(z.string().min(1).max(500)).min(1).max(12),
});

export type VerificationTarget = z.infer<typeof verificationTargetSchema>;
export type VerificationProgress = z.infer<typeof verificationProgressSchema>;
export type VerificationResult = z.infer<typeof verificationResultSchema>;
export type VerificationStatus = z.infer<typeof verificationStatusSchema>;
