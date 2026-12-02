import type {
  ElementGeometry,
  ElementSnapshot,
  LayoutSnapshot,
  ParentEvidence,
  ScanBudget,
} from '@layoutradar/shared-types';

import { fingerprintElement } from './fingerprint';
import { extractRelevantStyles } from './styles';
import { collectAuthoredStyleEvidence } from './source-rules';

const EXCLUDED_TAGS = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'TEMPLATE', 'HEAD']);
const INTERACTIVE_SELECTOR =
  'button,a[href],input,select,textarea,summary,[role="button"],[role="tab"],[role="link"]';
const COMPACT_TEXT_SELECTOR =
  'button,a,nav *,[role="tab"],[role="button"],label,summary,h1,h2,h3,h4,h5,h6';

interface CandidateRead {
  element: HTMLElement;
  rect: DOMRect;
  priority: number;
}

export function collectLayoutSnapshot(sessionId: string, budget: ScanBudget): LayoutSnapshot {
  const root = document.documentElement;
  const { candidates, visitedElementCount } = collectCandidates(budget);
  const selected = candidates
    .sort(
      (left, right) => right.priority - left.priority || documentOrder(left.element, right.element),
    )
    .slice(0, budget.maxElementsPerWidth);
  const sourceCandidates = selected
    .filter(({ priority }) => priority >= 45)
    .slice(0, 60)
    .map(({ element }) => element);
  const { rulesByElement, discovery } = collectAuthoredStyleEvidence(
    sourceCandidates,
    budget.maxStyleRulesPerIssue,
  );
  let textBudget = budget.maxTextElementsPerWidth;
  const elements: ElementSnapshot[] = [];

  for (const candidate of selected) {
    const style = getComputedStyle(candidate.element);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0)
      continue;
    const measureText =
      textBudget > 0 &&
      (candidate.element.matches(COMPACT_TEXT_SELECTOR) ||
        candidate.element.scrollWidth > candidate.element.clientWidth ||
        candidate.element.scrollHeight > candidate.element.clientHeight);
    if (measureText) textBudget -= 1;
    elements.push(
      snapshotElement(candidate, style, measureText, rulesByElement.get(candidate.element) ?? []),
    );
  }

  return {
    sessionId,
    viewportWidth: root.clientWidth,
    viewportHeight: root.clientHeight,
    documentScrollWidth: root.scrollWidth,
    documentScrollHeight: root.scrollHeight,
    candidateElementCount: candidates.length,
    visitedElementCount,
    sampled:
      candidates.length > budget.maxElementsPerWidth ||
      visitedElementCount >= budget.maxVisitedElements,
    styleSourceDiscovery: discovery,
    elements,
  };
}

function collectCandidates(budget: ScanBudget): {
  candidates: CandidateRead[];
  visitedElementCount: number;
} {
  const candidates: CandidateRead[] = [];
  const all = document.body?.querySelectorAll('*') ?? [];
  const visitedElementCount = Math.min(all.length, budget.maxVisitedElements);

  for (let index = 0; index < visitedElementCount; index += 1) {
    const element = all[index];
    if (
      !(element instanceof HTMLElement) ||
      EXCLUDED_TAGS.has(element.tagName) ||
      isExtensionOrDevNode(element)
    )
      continue;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    candidates.push({ element, rect, priority: priorityFor(element, rect) });
  }
  return { candidates, visitedElementCount };
}

function isExtensionOrDevNode(element: HTMLElement): boolean {
  return (
    element.closest(
      '#__layoutradar-overlay-host,[data-layoutradar-diagnostic],[data-layoutradar-devtool],plasmo-csui,plasmo-csui-root,#plasmo-shadow-container',
    ) !== null
  );
}

function priorityFor(element: HTMLElement, rect: DOMRect): number {
  let score = 10;
  if (element.matches(INTERACTIVE_SELECTOR)) score += 80;
  if (element.matches(COMPACT_TEXT_SELECTOR)) score += 35;
  if (element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight)
    score += 70;
  if (rect.left < 0 || rect.right > document.documentElement.clientWidth) score += 80;
  if (element.id !== '' || element.hasAttribute('data-testid')) score += 15;
  if (element.children.length > 0) score += 10;
  if (rect.bottom >= 0 && rect.top <= window.innerHeight) score += 20;
  return Math.min(200, score);
}

function snapshotElement(
  candidate: CandidateRead,
  style: CSSStyleDeclaration,
  measureText: boolean,
  authoredRules: ElementSnapshot['authoredRules'],
): ElementSnapshot {
  const element = candidate.element;
  const parent = parentEvidence(element.parentElement);
  return {
    fingerprint: fingerprintElement(element),
    geometry: geometryFor(candidate.rect),
    metrics: {
      scrollWidth: element.scrollWidth,
      scrollHeight: element.scrollHeight,
      clientWidth: element.clientWidth,
      clientHeight: element.clientHeight,
      offsetWidth: element.offsetWidth,
      offsetHeight: element.offsetHeight,
      visibleArea: visibleArea(candidate.rect),
      textLineCount: measureText ? textLineCount(element) : 0,
    },
    styles: extractRelevantStyles(style),
    authoredRules,
    ...(parent === undefined ? {} : { parent }),
    priority: candidate.priority,
  };
}

function parentEvidence(parent: HTMLElement | null): ParentEvidence | undefined {
  if (parent === null) return undefined;
  const rect = parent.getBoundingClientRect();
  const style = getComputedStyle(parent);
  return {
    fingerprint: fingerprintElement(parent),
    geometry: geometryFor(rect),
    styles: extractRelevantStyles(style),
    contentWidth: Math.max(0, parent.clientWidth - px(style.paddingLeft) - px(style.paddingRight)),
    contentHeight: Math.max(
      0,
      parent.clientHeight - px(style.paddingTop) - px(style.paddingBottom),
    ),
  };
}

function geometryFor(rect: DOMRect): ElementGeometry {
  return {
    x: rounded(rect.x),
    y: rounded(rect.y),
    width: rounded(rect.width),
    height: rounded(rect.height),
    top: rounded(rect.top),
    right: rounded(rect.right),
    bottom: rounded(rect.bottom),
    left: rounded(rect.left),
  };
}

function visibleArea(rect: DOMRect): number {
  const width = Math.max(0, Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0));
  const height = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
  return rounded(width * height);
}

function textLineCount(element: HTMLElement): number {
  const range = document.createRange();
  range.selectNodeContents(element);
  const tops = new Set<number>();
  for (const rect of [...range.getClientRects()].slice(0, 100)) {
    if (rect.width > 0 && rect.height > 0) tops.add(Math.round(rect.top * 2) / 2);
  }
  range.detach();
  return tops.size;
}

function documentOrder(left: Element, right: Element): number {
  return left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
}

function px(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}
function rounded(value: number): number {
  return Math.round(value * 10) / 10;
}
