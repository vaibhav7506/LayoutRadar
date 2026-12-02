import type {
  BoundaryComparison,
  DetectedIssue,
  ElementSnapshot,
  RelevantStyleProperty,
  RootCauseCandidate,
  StyleSourceDiscovery,
} from '@layoutradar/shared-types';

interface DiagnosisResult {
  diagnosis: {
    completeness: 'complete' | 'partial' | 'computed-only';
    message: string;
  };
  candidates: RootCauseCandidate[];
}

interface CandidateSpec {
  type: RootCauseCandidate['type'];
  title: string;
  explanation: string;
  properties: RelevantStyleProperty[];
  suggestion: string;
  relevance: number;
  owner?: 'element' | 'parent';
}

export function rankRootCauses(
  issue: DetectedIssue,
  element: ElementSnapshot | undefined,
  comparison: BoundaryComparison | undefined,
  sourceDiscovery: StyleSourceDiscovery | undefined,
): DiagnosisResult {
  if (element === undefined) {
    return {
      diagnosis: {
        completeness: 'computed-only',
        message:
          'The responsible element snapshot was unavailable; ranking uses detector evidence only.',
      },
      candidates: [fallbackCandidate(issue)],
    };
  }

  const specs = candidateSpecs(issue.type);
  const candidates = specs
    .map((spec) => scoreCandidate(spec, issue, element, comparison))
    .sort((left, right) => right.score - left.score || left.type.localeCompare(right.type))
    .slice(0, 5);
  const hasAuthoredEvidence = candidates.some((candidate) =>
    candidate.evidence.some(({ kind }) => kind === 'authored-rule'),
  );
  const completeness =
    hasAuthoredEvidence && sourceDiscovery?.status === 'complete'
      ? 'complete'
      : hasAuthoredEvidence || sourceDiscovery?.status === 'partial'
        ? 'partial'
        : 'computed-only';
  const message =
    completeness === 'complete'
      ? 'Matching accessible authored declarations and computed geometry were ranked together.'
      : completeness === 'partial'
        ? `${sourceDiscovery?.inaccessibleStylesheetCount ?? 0} stylesheet(s) were inaccessible or the safe rule budget was reached; computed evidence fills the gaps.`
        : 'No matching authored declaration was safely available; the diagnosis uses computed layout evidence and does not claim a source file or line.';

  return { diagnosis: { completeness, message }, candidates };
}

function scoreCandidate(
  spec: CandidateSpec,
  issue: DetectedIssue,
  element: ElementSnapshot,
  comparison: BoundaryComparison | undefined,
): RootCauseCandidate {
  const owner = spec.owner ?? 'element';
  const ownerSnapshot = owner === 'element' ? element : element.parent;
  const authoredMatches = element.authoredRules
    .map((rule) => ({
      rule,
      declarations: rule.declarations.filter((declaration) =>
        spec.properties.includes(declaration.property),
      ),
    }))
    .filter(({ declarations }) => declarations.length > 0);
  const directAuthored = authoredMatches.some(({ declarations }) =>
    declarations.some(({ overridden }) => !overridden),
  );
  const requiredWidth = element.geometry.width;
  const availableWidth = element.parent?.contentWidth ?? comparison?.failingWidth ?? requiredWidth;
  const overflow = Math.max(0, requiredWidth - availableWidth, issue.amount ?? 0);
  const adjacentBoundary =
    comparison !== undefined && Math.abs(comparison.failingWidth - comparison.workingWidth) <= 1;
  const relevantChanges =
    comparison?.changedProperties.filter(({ property }) => spec.properties.includes(property)) ??
    [];
  const layoutRelevant = layoutModelRelevant(spec.type, element);
  const score = clamp(
    spec.relevance +
      (overflow > 1 ? 14 : 5) +
      (adjacentBoundary ? 10 : 0) +
      (layoutRelevant ? 9 : 0) +
      (directAuthored ? 17 : authoredMatches.length > 0 ? 8 : 0) +
      (relevantChanges.length > 0 ? 8 : 0) -
      intentionalPenalty(issue, element),
  );
  const evidence: RootCauseCandidate['evidence'] = [
    {
      kind: 'geometry',
      label: 'Inline-space equation',
      value: `${round(requiredWidth)} px required − ${round(availableWidth)} px available = ${round(overflow)} px excess`,
    },
  ];
  if (adjacentBoundary && comparison !== undefined) {
    evidence.push({
      kind: 'boundary-change',
      label: 'Exact transition',
      value: `${comparison.workingWidth} px works; ${comparison.failingWidth} px fails`,
    });
  }
  for (const change of relevantChanges.slice(0, 3)) {
    evidence.push({
      kind: 'boundary-change',
      label: change.property,
      value: `${change.before ?? 'unset'} → ${change.after ?? 'unset'}`,
    });
  }
  for (const { rule, declarations } of authoredMatches.slice(-2)) {
    evidence.push({
      kind: 'authored-rule',
      label: `${rule.stylesheetName} · ${rule.selector}`,
      value: declarations
        .map(
          ({ property, value, overridden }) =>
            `${property}: ${value}${overridden ? ' (overridden)' : ''}`,
        )
        .join('; ')
        .slice(0, 500),
    });
  }
  if (authoredMatches.length === 0) {
    const computed = spec.properties
      .flatMap((property) => {
        const value = ownerSnapshot?.styles[property];
        return value === undefined ? [] : [`${property}: ${value}`];
      })
      .slice(0, 4);
    if (computed.length > 0) {
      evidence.push({
        kind: 'computed-style',
        label: `${owner} computed constraints`,
        value: computed.join('; '),
      });
    }
  }

  return {
    type: spec.type,
    title: spec.title,
    explanation: `${spec.explanation} The measured element needs ${round(requiredWidth)} px while ${round(availableWidth)} px is available at the failing boundary.`,
    score,
    confidence: score >= 75 ? 'high' : score >= 50 ? 'medium' : 'low',
    evidence: evidence.slice(0, 16),
    properties: spec.properties.slice(0, 12).map((property) => {
      const authoredRule = [...authoredMatches]
        .reverse()
        .find(({ declarations }) => declarations.some((item) => item.property === property))?.rule;
      const computedValue = ownerSnapshot?.styles[property];
      return {
        property,
        ...(computedValue === undefined ? {} : { computedValue }),
        owner,
        ...(authoredRule === undefined ? {} : { authoredRule }),
      };
    }),
    suggestedInvestigation: spec.suggestion,
  };
}

function candidateSpecs(type: DetectedIssue['type']): CandidateSpec[] {
  switch (type) {
    case 'fixed-width-constraint':
      return [
        spec(
          'authored-constraint',
          'Rigid authored size constraint',
          48,
          ['min-width', 'width', 'flex-basis'],
          'Investigate whether the rigid inline-size constraint should adapt below this boundary.',
        ),
        spec(
          'intrinsic-width',
          'Intrinsic content minimum',
          30,
          ['min-width', 'white-space', 'overflow-wrap'],
          'Investigate whether intrinsic content or wrapping is establishing a larger minimum width.',
        ),
        parentSpec(),
      ];
    case 'flex-shrink-failure':
      return [
        spec(
          'flex-minimum',
          'Flex item minimum prevents shrinking',
          50,
          ['min-width', 'min-inline-size', 'flex-shrink', 'flex-basis'],
          'Investigate whether this flex child needs a smaller minimum inline size or a different shrink policy.',
        ),
        spec(
          'intrinsic-width',
          'Intrinsic flex content is wider than available space',
          31,
          ['white-space', 'overflow-wrap', 'word-break'],
          'Investigate the child’s unbreakable content and intrinsic minimum width.',
        ),
        parentSpec(['display', 'flex-wrap', 'gap']),
      ];
    case 'grid-track-overflow':
      return [
        spec(
          'grid-tracks',
          'Resolved grid tracks exceed the container',
          52,
          ['grid-template-columns', 'grid-auto-columns', 'column-gap', 'min-width'],
          'Investigate fixed tracks, minimum track sizes, gaps, and intrinsic child minimums.',
        ),
        spec(
          'intrinsic-width',
          'Grid child intrinsic minimum expands a track',
          29,
          ['min-width', 'white-space', 'overflow-wrap'],
          'Investigate whether a grid child is forcing its track above the available width.',
        ),
        parentSpec(),
      ];
    case 'text-clipping':
      return [
        spec(
          'overflow-policy',
          'Overflow policy clips rendered text',
          47,
          ['overflow', 'overflow-x', 'overflow-y', 'height', 'width'],
          'Investigate whether clipping and the fixed box dimensions are intentional at this boundary.',
        ),
        spec(
          'text-formatting',
          'Text formatting exceeds the box',
          39,
          ['white-space', 'line-height', 'overflow-wrap', 'word-break', 'text-overflow'],
          'Investigate wrapping, line height, and word-breaking constraints before changing overflow.',
        ),
      ];
    case 'compact-control-wrap':
      return [
        spec(
          'text-formatting',
          'Compact control text wraps at the boundary',
          46,
          ['white-space', 'width', 'min-width', 'padding-left', 'padding-right'],
          'Investigate the control’s available inline space, padding, and wrapping policy.',
        ),
        parentSpec(),
      ];
    case 'element-escape':
      return [
        parentSpec([
          'overflow',
          'overflow-x',
          'overflow-y',
          'width',
          'padding-left',
          'padding-right',
        ]),
        spec(
          'authored-constraint',
          'Child sizing or positioning crosses the parent boundary',
          41,
          ['position', 'width', 'min-width', 'left', 'right', 'transform'],
          'Investigate child sizing, offsets, margins, and transforms relative to the clipping parent.',
        ),
      ];
    case 'horizontal-document-overflow':
      return [
        spec(
          'authored-constraint',
          'Element constraint extends the document',
          44,
          ['width', 'min-width', 'flex-basis', 'white-space'],
          'Investigate which rigid or intrinsic inline-size constraint extends beyond the viewport.',
        ),
        spec(
          'intrinsic-width',
          'Unbreakable intrinsic content extends the document',
          35,
          ['white-space', 'overflow-wrap', 'word-break', 'min-width'],
          'Investigate long unbreakable content and the element’s intrinsic minimum width.',
        ),
        parentSpec(),
      ];
  }
}

function spec(
  type: CandidateSpec['type'],
  title: string,
  relevance: number,
  properties: RelevantStyleProperty[],
  suggestion: string,
): CandidateSpec {
  return {
    type,
    title,
    relevance,
    properties,
    suggestion,
    explanation: title,
  };
}

function parentSpec(
  properties: RelevantStyleProperty[] = [
    'width',
    'min-width',
    'padding-left',
    'padding-right',
    'gap',
    'overflow',
  ],
): CandidateSpec {
  return {
    ...spec(
      'parent-constraint',
      'Parent content box constrains the child',
      27,
      properties,
      'Investigate the parent content width, padding, gaps, and overflow policy at this boundary.',
    ),
    owner: 'parent',
  };
}

function layoutModelRelevant(type: RootCauseCandidate['type'], element: ElementSnapshot): boolean {
  const parentDisplay = element.parent?.styles.display ?? '';
  if (type === 'flex-minimum') return parentDisplay.includes('flex');
  if (type === 'grid-tracks') return (element.styles.display ?? '').includes('grid');
  if (type === 'overflow-policy')
    return ['hidden', 'clip'].some((value) =>
      [
        element.styles.overflow,
        element.styles['overflow-x'],
        element.styles['overflow-y'],
      ].includes(value),
    );
  return false;
}

function intentionalPenalty(issue: DetectedIssue, element: ElementSnapshot): number {
  return issue.type === 'text-clipping' && element.styles['text-overflow'] === 'ellipsis' ? 30 : 0;
}

function fallbackCandidate(issue: DetectedIssue): RootCauseCandidate {
  return {
    type: 'unknown',
    title: 'Layout constraint requires more evidence',
    explanation: issue.likelyCause.explanation,
    score: 25,
    confidence: 'low',
    evidence: issue.evidence.slice(0, 8).map(({ label, value }) => ({
      kind: 'geometry',
      label,
      value,
    })),
    properties: issue.likelyCause.properties.map((property) => ({ property, owner: 'element' })),
    suggestedInvestigation: issue.likelyCause.suggestedInvestigation,
  };
}

function clamp(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}
function round(value: number): number {
  return Math.round(value * 10) / 10;
}
