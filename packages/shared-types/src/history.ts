import { z } from 'zod';

import { failureTypeSchema } from './issue';
import { scanConfigurationSchema, scanSessionIdSchema } from './scan';
import { compactFailureRangeSchema, verificationResultSchema } from './verification';

export const historyIssueSchema = z.object({
  groupKey: z.string().min(1).max(1_500),
  type: failureTypeSchema,
  title: z.string().min(1).max(180),
  selector: z.string().min(1).max(1_000),
  severity: z.enum(['warning', 'critical']),
  confidence: z.enum(['low', 'medium', 'high']),
  amount: z.number().finite().nonnegative().optional(),
  ranges: z.array(compactFailureRangeSchema).min(1).max(100),
  topCause: z.object({
    title: z.string().min(1).max(180),
    confidence: z.enum(['low', 'medium', 'high']),
    score: z.number().int().min(0).max(100),
    suggestedInvestigation: z.string().min(1).max(500),
    properties: z.array(z.string().max(80)).max(12),
  }),
  verification: verificationResultSchema.optional(),
});

export const scanHistorySessionSchema = z.object({
  id: scanSessionIdSchema,
  status: z.enum(['completed', 'cancelled', 'failed']),
  origin: z.string().url().max(512),
  route: z.string().max(2_048),
  pageTitle: z.string().max(200),
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime(),
  configuration: scanConfigurationSchema,
  summary: z.object({
    testedWidthCount: z.number().int().nonnegative(),
    issueCount: z.number().int().nonnegative(),
    criticalCount: z.number().int().nonnegative(),
    warningCount: z.number().int().nonnegative(),
    durationMs: z.number().nonnegative(),
  }),
  issues: z.array(historyIssueSchema).max(100),
});

export const scanHistorySchema = z.array(scanHistorySessionSchema).max(20);

export type HistoryIssue = z.infer<typeof historyIssueSchema>;
export type ScanHistorySession = z.infer<typeof scanHistorySessionSchema>;
