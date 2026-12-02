import { z } from 'zod';

const snapshotSessionIdSchema = z.string().uuid();

export const relevantStylePropertySchema = z.enum([
  'display',
  'visibility',
  'opacity',
  'content-visibility',
  'width',
  'min-width',
  'max-width',
  'height',
  'min-height',
  'max-height',
  'box-sizing',
  'inline-size',
  'min-inline-size',
  'max-inline-size',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'gap',
  'row-gap',
  'column-gap',
  'flex',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'flex-wrap',
  'align-items',
  'justify-content',
  'grid-template-columns',
  'grid-template-rows',
  'grid-auto-columns',
  'grid-auto-rows',
  'grid-column',
  'grid-row',
  'position',
  'inset',
  'top',
  'right',
  'bottom',
  'left',
  'z-index',
  'transform',
  'overflow',
  'overflow-x',
  'overflow-y',
  'white-space',
  'overflow-wrap',
  'word-break',
  'text-overflow',
  'line-height',
  'writing-mode',
  'contain',
]);

export const elementGeometrySchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().nonnegative(),
  height: z.number().finite().nonnegative(),
  top: z.number().finite(),
  right: z.number().finite(),
  bottom: z.number().finite(),
  left: z.number().finite(),
});

export const elementFingerprintSchema = z.object({
  primarySelector: z.string().min(1).max(1_000),
  fallbackSelectors: z.array(z.string().min(1).max(1_000)).max(6),
  tagName: z.string().min(1).max(40),
  id: z.string().max(200).optional(),
  classes: z.array(z.string().max(100)).max(12),
  role: z.string().max(100).optional(),
  accessibleName: z.string().max(80).optional(),
  textSignature: z.string().max(100).optional(),
  ancestrySignature: z.string().max(1_000),
});

export const elementMetricsSchema = z.object({
  scrollWidth: z.number().int().nonnegative(),
  scrollHeight: z.number().int().nonnegative(),
  clientWidth: z.number().int().nonnegative(),
  clientHeight: z.number().int().nonnegative(),
  offsetWidth: z.number().int().nonnegative(),
  offsetHeight: z.number().int().nonnegative(),
  visibleArea: z.number().finite().nonnegative(),
  textLineCount: z.number().int().nonnegative().max(1_000),
});

export const computedStyleEvidenceSchema = z.partialRecord(
  relevantStylePropertySchema,
  z.string().max(500),
);

export const authoredDeclarationSchema = z.object({
  property: relevantStylePropertySchema,
  value: z.string().min(1).max(500),
  important: z.boolean(),
  overridden: z.boolean(),
});

export const authoredStyleRuleSchema = z.object({
  stylesheetName: z.string().min(1).max(300),
  selector: z.string().min(1).max(1_000),
  mediaQuery: z.string().max(500).optional(),
  sourceLine: z.number().int().positive().optional(),
  declarations: z.array(authoredDeclarationSchema).min(1).max(20),
});

export const styleSourceDiscoverySchema = z.object({
  status: z.enum(['complete', 'partial', 'unavailable']),
  inspectedRuleCount: z.number().int().nonnegative(),
  inaccessibleStylesheetCount: z.number().int().nonnegative(),
  limitReached: z.boolean(),
});

export const parentEvidenceSchema = z.object({
  fingerprint: elementFingerprintSchema,
  geometry: elementGeometrySchema,
  styles: computedStyleEvidenceSchema,
  contentWidth: z.number().finite().nonnegative(),
  contentHeight: z.number().finite().nonnegative(),
});

export const elementSnapshotSchema = z.object({
  fingerprint: elementFingerprintSchema,
  geometry: elementGeometrySchema,
  metrics: elementMetricsSchema,
  styles: computedStyleEvidenceSchema,
  authoredRules: z.array(authoredStyleRuleSchema).max(20),
  parent: parentEvidenceSchema.optional(),
  priority: z.number().int().min(0).max(200),
});

export const scanBudgetSchema = z.object({
  maxVisitedElements: z.number().int().min(100).max(25_000),
  maxElementsPerWidth: z.number().int().min(25).max(1_000),
  maxTextElementsPerWidth: z.number().int().min(10).max(500),
  maxStyleRulesPerIssue: z.number().int().min(1).max(100),
  settleTimeoutMs: z.number().int().min(500).max(15_000),
});

export const layoutSnapshotSchema = z.object({
  sessionId: snapshotSessionIdSchema,
  viewportWidth: z.number().int().nonnegative(),
  viewportHeight: z.number().int().nonnegative(),
  documentScrollWidth: z.number().int().nonnegative(),
  documentScrollHeight: z.number().int().nonnegative(),
  candidateElementCount: z.number().int().nonnegative(),
  visitedElementCount: z.number().int().nonnegative(),
  sampled: z.boolean(),
  styleSourceDiscovery: styleSourceDiscoverySchema,
  elements: z.array(elementSnapshotSchema).max(1_000),
});

export type RelevantStyleProperty = z.infer<typeof relevantStylePropertySchema>;
export type ComputedStyleEvidence = z.infer<typeof computedStyleEvidenceSchema>;
export type AuthoredDeclaration = z.infer<typeof authoredDeclarationSchema>;
export type AuthoredStyleRule = z.infer<typeof authoredStyleRuleSchema>;
export type StyleSourceDiscovery = z.infer<typeof styleSourceDiscoverySchema>;
export type ElementGeometry = z.infer<typeof elementGeometrySchema>;
export type ElementFingerprint = z.infer<typeof elementFingerprintSchema>;
export type ElementMetrics = z.infer<typeof elementMetricsSchema>;
export type ParentEvidence = z.infer<typeof parentEvidenceSchema>;
export type ElementSnapshot = z.infer<typeof elementSnapshotSchema>;
export type ScanBudget = z.infer<typeof scanBudgetSchema>;
export type LayoutSnapshot = z.infer<typeof layoutSnapshotSchema>;
