import { z } from 'zod';

import {
  authoredStyleRuleSchema,
  elementFingerprintSchema,
  elementSnapshotSchema,
  parentEvidenceSchema,
  relevantStylePropertySchema,
} from './snapshot';

export const failureTypeSchema = z.enum([
  'horizontal-document-overflow',
  'element-escape',
  'fixed-width-constraint',
  'flex-shrink-failure',
  'grid-track-overflow',
  'text-clipping',
  'compact-control-wrap',
]);

export const issueEvidenceSchema = z.object({
  label: z.string().min(1).max(120),
  value: z.string().min(1).max(300),
});

export const likelyCauseSchema = z.object({
  title: z.string().min(1).max(160),
  explanation: z.string().min(1).max(500),
  suggestedInvestigation: z.string().min(1).max(500),
  properties: z.array(relevantStylePropertySchema).max(12),
});

export const detectedIssueSchema = z.object({
  issueKey: z.string().min(1).max(1_500),
  type: failureTypeSchema,
  width: z.number().int().nonnegative(),
  severity: z.enum(['warning', 'critical']),
  confidence: z.enum(['low', 'medium', 'high']),
  title: z.string().min(1).max(160),
  element: elementFingerprintSchema,
  amount: z.number().finite().nonnegative().optional(),
  evidence: z.array(issueEvidenceSchema).min(1).max(16),
  likelyCause: likelyCauseSchema,
});

export const propertyChangeSchema = z.object({
  property: relevantStylePropertySchema,
  before: z.string().max(300).optional(),
  after: z.string().max(300).optional(),
});

export const geometryChangeSchema = z.object({
  metric: z.enum([
    'element-width',
    'element-height',
    'element-left',
    'element-right',
    'parent-width',
    'parent-height',
    'right-overflow',
    'text-lines',
  ]),
  before: z.number().finite(),
  after: z.number().finite(),
  delta: z.number().finite(),
});

export const boundaryComparisonSchema = z.object({
  workingWidth: z.number().int().nonnegative(),
  failingWidth: z.number().int().nonnegative(),
  elementBefore: elementSnapshotSchema,
  elementAfter: elementSnapshotSchema,
  parentBefore: parentEvidenceSchema.optional(),
  parentAfter: parentEvidenceSchema.optional(),
  changedProperties: z.array(propertyChangeSchema).max(20),
  geometryChanges: z.array(geometryChangeSchema).max(20),
});

export const failureRangeSchema = z.object({
  startWidth: z.number().int().nonnegative(),
  endWidth: z.number().int().nonnegative(),
  firstFailingWidth: z.number().int().nonnegative(),
  lastWorkingWidth: z.number().int().nonnegative().optional(),
  comparison: boundaryComparisonSchema.optional(),
});

export const groupedIssueSchema = z.object({
  groupKey: z.string().min(1).max(1_500),
  representative: detectedIssueSchema,
  occurrenceCount: z.number().int().positive(),
  testedFailureWidths: z.array(z.number().int().nonnegative()).max(5_000),
  ranges: z.array(failureRangeSchema).min(1).max(100),
  diagnosis: z.object({
    completeness: z.enum(['complete', 'partial', 'computed-only']),
    message: z.string().min(1).max(500),
  }),
  rootCauseCandidates: z
    .array(
      z.object({
        type: z.enum([
          'authored-constraint',
          'parent-constraint',
          'flex-minimum',
          'grid-tracks',
          'intrinsic-width',
          'overflow-policy',
          'text-formatting',
          'unknown',
        ]),
        title: z.string().min(1).max(180),
        explanation: z.string().min(1).max(700),
        score: z.number().int().min(0).max(100),
        confidence: z.enum(['high', 'medium', 'low']),
        evidence: z
          .array(
            z.object({
              kind: z.enum(['geometry', 'computed-style', 'authored-rule', 'boundary-change']),
              label: z.string().min(1).max(160),
              value: z.string().min(1).max(500),
            }),
          )
          .min(1)
          .max(16),
        properties: z
          .array(
            z.object({
              property: relevantStylePropertySchema,
              computedValue: z.string().max(500).optional(),
              owner: z.enum(['element', 'parent']),
              authoredRule: authoredStyleRuleSchema.optional(),
            }),
          )
          .max(12),
        suggestedInvestigation: z.string().min(1).max(500),
      }),
    )
    .min(1)
    .max(8),
});

export const widthMapSegmentSchema = z.object({
  startWidth: z.number().int().nonnegative(),
  endWidth: z.number().int().nonnegative(),
  state: z.enum(['passing', 'warning', 'failing', 'not-tested']),
  issueGroupKeys: z.array(z.string().min(1).max(1_500)).max(100),
});

export const scanResultsSchema = z.object({
  minimumWidth: z.number().int().nonnegative(),
  maximumWidth: z.number().int().nonnegative(),
  testedWidthCount: z.number().int().nonnegative(),
  coarseWidthCount: z.number().int().nonnegative(),
  adaptiveWidthCount: z.number().int().nonnegative(),
  totalIssueGroupCount: z.number().int().nonnegative(),
  resultsTruncated: z.boolean(),
  issueGroups: z.array(groupedIssueSchema).max(100),
  widthMap: z.array(widthMapSegmentSchema).max(500),
});

export type FailureType = z.infer<typeof failureTypeSchema>;
export type IssueEvidence = z.infer<typeof issueEvidenceSchema>;
export type LikelyCause = z.infer<typeof likelyCauseSchema>;
export type DetectedIssue = z.infer<typeof detectedIssueSchema>;
export type PropertyChange = z.infer<typeof propertyChangeSchema>;
export type GeometryChange = z.infer<typeof geometryChangeSchema>;
export type BoundaryComparison = z.infer<typeof boundaryComparisonSchema>;
export type FailureRange = z.infer<typeof failureRangeSchema>;
export type GroupedIssue = z.infer<typeof groupedIssueSchema>;
export type RootCauseCandidate = GroupedIssue['rootCauseCandidates'][number];
export type WidthMapSegment = z.infer<typeof widthMapSegmentSchema>;
export type ScanResults = z.infer<typeof scanResultsSchema>;
