import { z } from 'zod';

import { boundaryComparisonSchema } from './issue';
import { scanSessionIdSchema } from './scan';
import { elementGeometrySchema } from './snapshot';

export const overlayModeSchema = z.enum(['overlay', 'side-by-side', 'flicker']);

export const overlayRenderPayloadSchema = z.object({
  sessionId: scanSessionIdSchema,
  sourceUrl: z.string().url().max(4_096),
  targetWidth: z.number().int().min(240).max(10_000),
  viewportHeight: z.number().int().min(320).max(10_000),
  title: z.string().min(1).max(180),
  selector: z.string().min(1).max(1_000),
  mode: overlayModeSchema,
  visible: z.boolean(),
  locked: z.boolean(),
  comparison: boundaryComparisonSchema,
  collisionRegion: elementGeometrySchema.optional(),
});

export type OverlayMode = z.infer<typeof overlayModeSchema>;
export type OverlayRenderPayload = z.infer<typeof overlayRenderPayloadSchema>;
