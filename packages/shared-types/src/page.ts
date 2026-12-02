import { z } from 'zod';

export const pageAvailabilitySchema = z.enum(['ready', 'restricted', 'unavailable']);

export const inspectedPageSchema = z.object({
  tabId: z.number().int().nonnegative(),
  title: z.string().max(200),
  url: z.string().max(4096),
  origin: z.string().max(512),
  availability: pageAvailabilitySchema,
  reason: z.string().max(300).optional(),
});

export type InspectedPage = z.infer<typeof inspectedPageSchema>;
