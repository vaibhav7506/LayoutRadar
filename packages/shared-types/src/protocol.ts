import { z } from 'zod';

import {
  scanConfigurationSchema,
  scanFailureSchema,
  scanMeasurementSchema,
  scanProgressSchema,
  scanSessionIdSchema,
  scanStatusSchema,
} from './scan';
import { layoutSnapshotSchema, scanBudgetSchema } from './snapshot';
import { overlayRenderPayloadSchema } from './overlay';
import {
  verificationProgressSchema,
  verificationResultSchema,
  verificationTargetSchema,
} from './verification';

export const MAX_MESSAGE_BYTES = 2 * 1024 * 1024;

const requestIdSchema = z.string().uuid();

export const pingRequestedSchema = z.object({
  type: z.literal('PING_REQUESTED'),
  requestId: requestIdSchema,
});

export const pingRespondedSchema = z.object({
  type: z.literal('PING_RESPONDED'),
  requestId: requestIdSchema,
  payload: z.object({
    title: z.string().max(200),
    url: z.string().url().max(4096),
    viewportWidth: z.number().int().nonnegative(),
    viewportHeight: z.number().int().nonnegative(),
  }),
});

export const getActivePageRequestedSchema = z.object({
  type: z.literal('GET_ACTIVE_PAGE_REQUESTED'),
  requestId: requestIdSchema,
});

export const activePageRespondedSchema = z.object({
  type: z.literal('ACTIVE_PAGE_RESPONDED'),
  requestId: requestIdSchema,
  payload: z.object({
    tabId: z.number().int().nonnegative(),
    title: z.string().max(200),
    url: z.string().max(4096),
    origin: z.string().max(512),
    availability: z.enum(['ready', 'restricted', 'unavailable']),
    reason: z.string().max(300).optional(),
  }),
});

export const pingActivePageRequestedSchema = z.object({
  type: z.literal('PING_ACTIVE_PAGE_REQUESTED'),
  requestId: requestIdSchema,
});

export const protocolErrorSchema = z.object({
  type: z.literal('PROTOCOL_ERROR'),
  requestId: requestIdSchema,
  payload: z.object({
    code: z.union([
      z.enum(['INVALID_MESSAGE', 'PAGE_NOT_ACCESSIBLE', 'CONTENT_SCRIPT_UNAVAILABLE']),
      scanFailureSchema.shape.code,
    ]),
    message: z.string().max(300),
    retryable: z.boolean(),
  }),
});

export const scanStartRequestedSchema = z.object({
  type: z.literal('SCAN_START_REQUESTED'),
  requestId: requestIdSchema,
  payload: z.object({
    sessionId: scanSessionIdSchema,
    sourceTabId: z.number().int().nonnegative(),
    sourceUrl: z.string().url().max(4096),
    configuration: scanConfigurationSchema,
  }),
});

export const scanAcceptedSchema = z.object({
  type: z.literal('SCAN_ACCEPTED'),
  requestId: requestIdSchema,
  payload: z.object({ sessionId: scanSessionIdSchema, status: scanStatusSchema }),
});

export const scanControlRequestedSchema = z.object({
  type: z.literal('SCAN_CONTROL_REQUESTED'),
  requestId: requestIdSchema,
  payload: z.object({
    sessionId: scanSessionIdSchema,
    action: z.enum(['pause', 'resume', 'cancel']),
  }),
});

export const scanProgressUpdatedSchema = z.object({
  type: z.literal('SCAN_PROGRESS_UPDATED'),
  payload: scanProgressSchema,
});

export const scanCompletedSchema = z.object({
  type: z.literal('SCAN_COMPLETED'),
  payload: scanProgressSchema,
});

export const scanCancelledSchema = z.object({
  type: z.literal('SCAN_CANCELLED'),
  payload: scanProgressSchema,
});

export const scanFailedSchema = z.object({
  type: z.literal('SCAN_FAILED'),
  payload: scanFailureSchema,
});

export const scanPrepareRequestedSchema = z.object({
  type: z.literal('SCAN_PREPARE_REQUESTED'),
  requestId: requestIdSchema,
  payload: z.object({
    sessionId: scanSessionIdSchema,
    scanTabId: z.number().int().nonnegative(),
    freezeMotion: z.boolean(),
    waitForFonts: z.boolean(),
    settleTimeoutMs: z.number().int().min(500).max(15_000),
    budget: scanBudgetSchema,
  }),
});

export const scanContentReadySchema = z.object({
  type: z.literal('SCAN_CONTENT_READY'),
  requestId: requestIdSchema,
  payload: z.object({
    sessionId: scanSessionIdSchema,
    tabId: z.number().int().nonnegative(),
    url: z.string().url().max(4096),
    readyState: z.enum(['loading', 'interactive', 'complete']),
  }),
});

export const scanContentReadyAcknowledgedSchema = z.object({
  type: z.literal('SCAN_CONTENT_READY_ACKNOWLEDGED'),
  requestId: requestIdSchema,
  payload: z.object({ sessionId: scanSessionIdSchema }),
});

export const scanPreparedSchema = z.object({
  type: z.literal('SCAN_PREPARED'),
  requestId: requestIdSchema,
  payload: z.object({ sessionId: scanSessionIdSchema }),
});

export const scanMeasureRequestedSchema = z.object({
  type: z.literal('SCAN_MEASURE_REQUESTED'),
  requestId: requestIdSchema,
  payload: z.object({ sessionId: scanSessionIdSchema, targetWidth: z.number().int().positive() }),
});

export const widthMeasuredSchema = z.object({
  type: z.literal('WIDTH_MEASURED'),
  requestId: requestIdSchema,
  payload: z.object({
    sessionId: scanSessionIdSchema,
    measurement: scanMeasurementSchema,
    snapshot: layoutSnapshotSchema,
  }),
});

export const scanCleanupRequestedSchema = z.object({
  type: z.literal('SCAN_CLEANUP_REQUESTED'),
  requestId: requestIdSchema,
  payload: z.object({ sessionId: scanSessionIdSchema }),
});

export const scanCleanedSchema = z.object({
  type: z.literal('SCAN_CLEANED'),
  requestId: requestIdSchema,
  payload: z.object({ sessionId: scanSessionIdSchema }),
});

export const overlayShowRequestedSchema = z.object({
  type: z.literal('OVERLAY_SHOW_REQUESTED'),
  requestId: requestIdSchema,
  payload: overlayRenderPayloadSchema,
});

export const overlayRenderRequestedSchema = z.object({
  type: z.literal('OVERLAY_RENDER_REQUESTED'),
  requestId: requestIdSchema,
  payload: overlayRenderPayloadSchema,
});

export const overlayRenderedSchema = z.object({
  type: z.literal('OVERLAY_RENDERED'),
  requestId: requestIdSchema,
  payload: z.object({
    sessionId: scanSessionIdSchema,
    viewportWidth: z.number().int().nonnegative(),
    viewportHeight: z.number().int().nonnegative(),
  }),
});

export const overlayCloseRequestedSchema = z.object({
  type: z.literal('OVERLAY_CLOSE_REQUESTED'),
  requestId: requestIdSchema,
  payload: z.object({ sessionId: scanSessionIdSchema }),
});

export const overlayClosedSchema = z.object({
  type: z.literal('OVERLAY_CLOSED'),
  requestId: requestIdSchema,
  payload: z.object({ sessionId: scanSessionIdSchema }),
});

export const verifyIssueRequestedSchema = z.object({
  type: z.literal('VERIFY_ISSUE_REQUESTED'),
  requestId: requestIdSchema,
  payload: verificationTargetSchema,
});

export const verifyIssueAcceptedSchema = z.object({
  type: z.literal('VERIFY_ISSUE_ACCEPTED'),
  requestId: requestIdSchema,
  payload: z.object({
    verificationId: verificationTargetSchema.shape.verificationId,
    groupKey: verificationTargetSchema.shape.groupKey,
  }),
});

export const verificationProgressUpdatedSchema = z.object({
  type: z.literal('VERIFICATION_PROGRESS_UPDATED'),
  payload: verificationProgressSchema,
});

export const issueVerificationCompletedSchema = z.object({
  type: z.literal('ISSUE_VERIFICATION_COMPLETED'),
  payload: verificationResultSchema,
});

export const issueVerificationFailedSchema = z.object({
  type: z.literal('ISSUE_VERIFICATION_FAILED'),
  payload: z.object({
    verificationId: verificationTargetSchema.shape.verificationId,
    groupKey: verificationTargetSchema.shape.groupKey,
    message: z.string().min(1).max(500),
  }),
});

export const extensionMessageSchema = z.discriminatedUnion('type', [
  pingRequestedSchema,
  pingRespondedSchema,
  getActivePageRequestedSchema,
  activePageRespondedSchema,
  pingActivePageRequestedSchema,
  protocolErrorSchema,
  scanStartRequestedSchema,
  scanAcceptedSchema,
  scanControlRequestedSchema,
  scanProgressUpdatedSchema,
  scanCompletedSchema,
  scanCancelledSchema,
  scanFailedSchema,
  scanPrepareRequestedSchema,
  scanContentReadySchema,
  scanContentReadyAcknowledgedSchema,
  scanPreparedSchema,
  scanMeasureRequestedSchema,
  widthMeasuredSchema,
  scanCleanupRequestedSchema,
  scanCleanedSchema,
  overlayShowRequestedSchema,
  overlayRenderRequestedSchema,
  overlayRenderedSchema,
  overlayCloseRequestedSchema,
  overlayClosedSchema,
  verifyIssueRequestedSchema,
  verifyIssueAcceptedSchema,
  verificationProgressUpdatedSchema,
  issueVerificationCompletedSchema,
  issueVerificationFailedSchema,
]);

export type PingRequested = z.infer<typeof pingRequestedSchema>;
export type PingResponded = z.infer<typeof pingRespondedSchema>;
export type ExtensionMessage = z.infer<typeof extensionMessageSchema>;
export type ActivePageResponded = z.infer<typeof activePageRespondedSchema>;
export type ProtocolError = z.infer<typeof protocolErrorSchema>;
export type ScanStartRequested = z.infer<typeof scanStartRequestedSchema>;
export type ScanControlRequested = z.infer<typeof scanControlRequestedSchema>;
export type OverlayShowRequested = z.infer<typeof overlayShowRequestedSchema>;
export type OverlayCloseRequested = z.infer<typeof overlayCloseRequestedSchema>;
export type VerifyIssueRequested = z.infer<typeof verifyIssueRequestedSchema>;

export function parseExtensionMessage(value: unknown): ExtensionMessage {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new Error('Extension message could not be serialized.');
  if (serialized.length > MAX_MESSAGE_BYTES) {
    throw new Error('Extension message exceeded the allowed size.');
  }
  return extensionMessageSchema.parse(value);
}
