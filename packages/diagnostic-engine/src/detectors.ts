import type { DetectedIssue, ElementSnapshot, LayoutSnapshot } from '@layoutradar/shared-types';

import {
  compactTextElement,
  isLikelyDecorativeOverflow,
  isOverlayLike,
  issueKey,
  overflowAllowance,
  px,
  style,
  type Detector,
} from './helpers';

const horizontalOverflow: Detector = (snapshot) => {
  const overflow = snapshot.documentScrollWidth - snapshot.viewportWidth;
  if (overflow <= 1) return [];
  const culprit = snapshot.elements
    .filter((element) => !isOverlayLike(element) && !isLikelyDecorativeOverflow(element))
    .sort((left, right) => outsideAmount(right, snapshot) - outsideAmount(left, snapshot))[0];
  if (culprit === undefined || outsideAmount(culprit, snapshot) <= 1) return [];
  const amount = Math.max(overflow, outsideAmount(culprit, snapshot));
  return [
    makeIssue(
      culprit,
      snapshot,
      'horizontal-document-overflow',
      'Horizontal document overflow',
      amount,
      [
        ['Viewport width', `${snapshot.viewportWidth} px`],
        ['Document scroll width', `${snapshot.documentScrollWidth} px`],
        ['Outside viewport', `${rounded(amount)} px`],
      ],
      'A rendered element extends beyond the layout viewport',
      'Investigate the element width, minimum width, intrinsic content, or its parent layout constraint.',
      ['width', 'min-width', 'max-width', 'overflow-x'],
    ),
  ];
};

const elementEscape: Detector = (snapshot) =>
  snapshot.elements.flatMap((element) => {
    const parent = element.parent;
    if (parent === undefined || isOverlayLike(element) || isLikelyDecorativeOverflow(element))
      return [];
    const horizontal = Math.max(
      parent.geometry.left - element.geometry.left,
      element.geometry.right - parent.geometry.right,
      0,
    );
    const vertical = Math.max(
      parent.geometry.top - element.geometry.top,
      element.geometry.bottom - parent.geometry.bottom,
      0,
    );
    const amount = Math.max(horizontal, vertical);
    if (amount <= 2) return [];
    const axis = horizontal >= vertical ? 'x' : 'y';
    if (overflowAllowance(parent.styles, axis) === 'visible') return [];
    return [
      makeIssue(
        element,
        snapshot,
        'element-escape',
        'Element escapes its parent',
        amount,
        [
          ['Escape direction', axis === 'x' ? 'Horizontal' : 'Vertical'],
          ['Escape amount', `${rounded(amount)} px`],
          ['Parent overflow', overflowAllowance(parent.styles, axis) || 'visible'],
        ],
        'The child geometry exceeds a clipping or scrolling parent boundary',
        'Investigate sizing, positioning, margins, and the parent overflow policy.',
        ['position', 'width', 'min-width', 'overflow'],
      ),
    ];
  });

const fixedWidth: Detector = (snapshot) =>
  snapshot.elements.flatMap((element) => {
    const available = element.parent?.contentWidth;
    if (available === undefined || element.geometry.width <= available + 1) return [];
    const declared =
      px(style(element.styles, 'min-width')) ??
      px(style(element.styles, 'width')) ??
      px(style(element.styles, 'flex-basis'));
    if (declared === undefined || declared <= available + 1) return [];
    const amount = element.geometry.width - available;
    return [
      makeIssue(
        element,
        snapshot,
        'fixed-width-constraint',
        'Rigid width exceeds available space',
        amount,
        [
          ['Required width', `${rounded(element.geometry.width)} px`],
          ['Available width', `${rounded(available)} px`],
          ['Rigid constraint', `${declared} px`],
        ],
        'A pixel-based width constraint is larger than the parent content box',
        'Investigate whether this rigid width or minimum width should adapt at this viewport.',
        ['width', 'min-width', 'flex-basis', 'box-sizing'],
      ),
    ];
  });

const flexShrink: Detector = (snapshot) =>
  snapshot.elements.flatMap((element) => {
    if (!style(element.parent?.styles ?? {}, 'display').includes('flex')) return [];
    const available = element.parent?.contentWidth ?? 0;
    const overflow = element.geometry.width - available;
    const shrinkBlocked =
      style(element.styles, 'flex-shrink') === '0' || style(element.styles, 'min-width') === 'auto';
    if (overflow <= 1 || !shrinkBlocked) return [];
    return [
      makeIssue(
        element,
        snapshot,
        'flex-shrink-failure',
        'Flex item cannot shrink into its parent',
        overflow,
        [
          ['Flex shrink', style(element.styles, 'flex-shrink') || '1'],
          ['Minimum width', style(element.styles, 'min-width') || 'auto'],
          ['Overflow', `${rounded(overflow)} px`],
        ],
        'The flex item retains a rigid or intrinsic minimum size',
        'Investigate whether the flex child needs a smaller minimum inline size or a different shrink policy.',
        ['flex-shrink', 'flex-basis', 'min-width', 'white-space'],
      ),
    ];
  });

const gridOverflow: Detector = (snapshot) =>
  snapshot.elements.flatMap((element) => {
    if (!style(element.styles, 'display').includes('grid')) return [];
    const required = gridRequiredWidth(element);
    const available = element.metrics.clientWidth;
    const overflow = Math.max(element.metrics.scrollWidth, required) - available;
    if (overflow <= 1) return [];
    return [
      makeIssue(
        element,
        snapshot,
        'grid-track-overflow',
        'Grid tracks exceed the grid container',
        overflow,
        [
          ['Resolved tracks', style(element.styles, 'grid-template-columns') || 'unavailable'],
          ['Required width', `${rounded(Math.max(element.metrics.scrollWidth, required))} px`],
          ['Available width', `${available} px`],
        ],
        'Resolved grid tracks and gaps require more space than the grid content box',
        'Investigate fixed tracks, minimum track sizes, gaps, and child intrinsic minimum widths.',
        ['grid-template-columns', 'column-gap', 'min-width'],
      ),
    ];
  });

const textClipping: Detector = (snapshot) =>
  snapshot.elements.flatMap((element) => {
    const horizontal = element.metrics.scrollWidth - element.metrics.clientWidth;
    const vertical = element.metrics.scrollHeight - element.metrics.clientHeight;
    const clipped = ['hidden', 'clip'].includes(
      overflowAllowance(element.styles, horizontal >= vertical ? 'x' : 'y'),
    );
    const intentionalEllipsis =
      style(element.styles, 'text-overflow') === 'ellipsis' &&
      clipped &&
      ['nowrap', 'pre'].includes(style(element.styles, 'white-space'));
    if (
      Math.max(horizontal, vertical) <= 1 ||
      !clipped ||
      intentionalEllipsis ||
      element.metrics.textLineCount === 0
    )
      return [];
    const amount = Math.max(horizontal, vertical);
    return [
      makeIssue(
        element,
        snapshot,
        'text-clipping',
        'Visible text is clipped',
        amount,
        [
          ['Scroll size', `${element.metrics.scrollWidth} x ${element.metrics.scrollHeight} px`],
          ['Client size', `${element.metrics.clientWidth} x ${element.metrics.clientHeight} px`],
          ['Text overflow', style(element.styles, 'text-overflow') || 'clip'],
        ],
        'Text content is larger than a box that clips overflow',
        'Investigate the fixed dimensions, line height, white-space, and overflow rules.',
        ['overflow', 'text-overflow', 'white-space', 'line-height', 'height'],
      ),
    ];
  });

const compactWrap: Detector = (snapshot) =>
  snapshot.elements.flatMap((element) => {
    if (!compactTextElement(element) || element.metrics.textLineCount <= 1) return [];
    return [
      makeIssue(
        element,
        snapshot,
        'compact-control-wrap',
        'Compact control text wraps',
        element.metrics.textLineCount,
        [
          ['Text lines', String(element.metrics.textLineCount)],
          ['Element height', `${rounded(element.geometry.height)} px`],
          ['White space', style(element.styles, 'white-space') || 'normal'],
        ],
        'A compact label changed to multiple rendered lines',
        'Investigate available inline space, wrapping rules, padding, and sibling constraints.',
        ['white-space', 'width', 'min-width', 'padding-left', 'padding-right'],
      ),
    ];
  });

export const CORE_DETECTORS: readonly Detector[] = [
  horizontalOverflow,
  elementEscape,
  fixedWidth,
  flexShrink,
  gridOverflow,
  textClipping,
  compactWrap,
];

export function detectLayoutFailures(snapshot: LayoutSnapshot): DetectedIssue[] {
  const issues = CORE_DETECTORS.flatMap((detector) => detector(snapshot));
  return [...new Map(issues.map((issue) => [issue.issueKey, issue])).values()];
}

function makeIssue(
  element: ElementSnapshot,
  snapshot: LayoutSnapshot,
  type: DetectedIssue['type'],
  title: string,
  amount: number,
  evidencePairs: Array<[string, string]>,
  explanation: string,
  suggestedInvestigation: string,
  properties: DetectedIssue['likelyCause']['properties'],
): DetectedIssue {
  return {
    issueKey: issueKey(type, element),
    type,
    width: snapshot.viewportWidth,
    severity: amount > 24 ? 'critical' : 'warning',
    confidence: evidencePairs.length >= 3 ? 'high' : 'medium',
    title,
    element: element.fingerprint,
    amount: rounded(amount),
    evidence: evidencePairs.map(([label, value]) => ({ label, value })),
    likelyCause: { title: explanation, explanation, suggestedInvestigation, properties },
  };
}

function outsideAmount(element: ElementSnapshot, snapshot: LayoutSnapshot): number {
  return Math.max(-element.geometry.left, element.geometry.right - snapshot.viewportWidth, 0);
}
function gridRequiredWidth(element: ElementSnapshot): number {
  const tracks = (
    style(element.styles, 'grid-template-columns').match(/-?\d+(?:\.\d+)?px/g) ?? []
  ).map(Number.parseFloat);
  const gap = px(style(element.styles, 'column-gap')) ?? 0;
  return tracks.reduce((sum, value) => sum + value, 0) + Math.max(0, tracks.length - 1) * gap;
}
function rounded(value: number): number {
  return Math.round(value * 10) / 10;
}
