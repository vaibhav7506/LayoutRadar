import { z } from 'zod';

import { detectedIssueSchema, scanResultsSchema } from './issue';
import { scanPrecisionSchema } from './settings';

export const scanSessionIdSchema = z.string().uuid();

export const scanConfigurationSchema = z
  .object({
    minimumWidth: z.number().int().min(240).max(10_000),
    maximumWidth: z.number().int().min(240).max(10_000),
    viewportHeight: z.number().int().min(320).max(10_000),
    precision: scanPrecisionSchema,
    freezeMotion: z.boolean(),
    waitForFonts: z.boolean(),
    keepScanWindowOpen: z.boolean(),
    settleTimeoutMs: z.number().int().min(500).max(15_000),
  })
  .refine((configuration) => configuration.minimumWidth < configuration.maximumWidth, {
    message: 'Minimum width must be less than maximum width.',
    path: ['maximumWidth'],
  });

export const scanStatusSchema = z.enum([
  'preparing',
  'running',
  'paused',
  'cancelling',
  'completed',
  'cancelled',
  'failed',
]);

export const scanLifecycleStateSchema = z.enum([
  'IDLE',
  'CREATING_SCAN_WINDOW',
  'NAVIGATING',
  'INJECTING_CONTENT_SCRIPT',
  'WAITING_FOR_CONTENT_READY',
  'WAITING_FOR_PAGE_SETTLE',
  'MEASURING_WIDTH',
  'PROCESSING_SNAPSHOT',
  'ADVANCING_WIDTH',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
]);

export const scanErrorCodeSchema = z.enum([
  'PAGE_NOT_ACCESSIBLE',
  'PERMISSION_DENIED',
  'SCAN_WINDOW_BLOCKED',
  'PAGE_LOAD_TIMEOUT',
  'PAGE_SETTLE_TIMEOUT',
  'TAB_CLOSED',
  'PAGE_NAVIGATED',
  'CONTENT_SCRIPT_UNAVAILABLE',
  'SNAPSHOT_INVALID',
  'STORAGE_FAILURE',
  'SCAN_CANCELLED',
  'SCAN_ALREADY_RUNNING',
]);

export const scanMeasurementSchema = z.object({
  targetWidth: z.number().int().nonnegative(),
  viewportWidth: z.number().int().nonnegative(),
  viewportHeight: z.number().int().nonnegative(),
  documentScrollWidth: z.number().int().nonnegative(),
  documentScrollHeight: z.number().int().nonnegative(),
  settleDurationMs: z.number().nonnegative(),
  settleTimedOut: z.boolean(),
  snapshotElementCount: z.number().int().nonnegative(),
  candidateElementCount: z.number().int().nonnegative(),
  sampled: z.boolean(),
  outerWidth: z.number().int().nonnegative().optional(),
  outerHeight: z.number().int().nonnegative().optional(),
});

export const scanProgressSchema = z.object({
  sessionId: scanSessionIdSchema,
  status: scanStatusSchema,
  currentWidth: z.number().int().nonnegative().optional(),
  testedWidths: z.array(z.number().int().nonnegative()).max(5_000),
  totalWidths: z.number().int().positive(),
  percentage: z.number().min(0).max(100),
  elapsedMs: z.number().nonnegative(),
  measurements: z.array(scanMeasurementSchema).max(5_000),
  suspectedIssueCount: z.number().int().nonnegative(),
  latestIssues: z.array(detectedIssueSchema).max(10),
  stage: z.enum(['coarse-sweep', 'boundary-narrowing', 'complete']),
  unresolvedBoundaryCount: z.number().int().nonnegative(),
  results: scanResultsSchema.optional(),
  lifecycleState: scanLifecycleStateSchema.optional(),
});

export const scanFailureSchema = z.object({
  sessionId: scanSessionIdSchema,
  code: scanErrorCodeSchema,
  message: z.string().max(500),
  preservedWidths: z.array(z.number().int().nonnegative()).max(5_000),
  retryable: z.boolean(),
});

export type ScanConfiguration = z.infer<typeof scanConfigurationSchema>;
export type ScanStatus = z.infer<typeof scanStatusSchema>;
export type ScanLifecycleState = z.infer<typeof scanLifecycleStateSchema>;
export type ScanErrorCode = z.infer<typeof scanErrorCodeSchema>;
export type ScanMeasurement = z.infer<typeof scanMeasurementSchema>;
export type ScanProgress = z.infer<typeof scanProgressSchema>;
export type ScanFailure = z.infer<typeof scanFailureSchema>;
