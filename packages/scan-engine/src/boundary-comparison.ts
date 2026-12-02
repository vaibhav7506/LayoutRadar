import type {
  BoundaryComparison,
  DetectedIssue,
  ElementSnapshot,
  GeometryChange,
  LayoutSnapshot,
  PropertyChange,
  RelevantStyleProperty,
} from '@layoutradar/shared-types';

import { fingerprintSimilarity } from './fingerprint';

export function compareBoundary(
  issue: DetectedIssue,
  working: LayoutSnapshot,
  failing: LayoutSnapshot,
): BoundaryComparison | undefined {
  const elementAfter = bestMatch(issue.element, failing.elements);
  const elementBefore = bestMatch(issue.element, working.elements);
  if (elementBefore === undefined || elementAfter === undefined) return undefined;

  return {
    workingWidth: working.viewportWidth,
    failingWidth: failing.viewportWidth,
    elementBefore,
    elementAfter,
    ...(elementBefore.parent === undefined ? {} : { parentBefore: elementBefore.parent }),
    ...(elementAfter.parent === undefined ? {} : { parentAfter: elementAfter.parent }),
    changedProperties: changedProperties(elementBefore, elementAfter),
    geometryChanges: geometryChanges(elementBefore, elementAfter, working, failing),
  };
}

function bestMatch(
  fingerprint: DetectedIssue['element'],
  elements: readonly ElementSnapshot[],
): ElementSnapshot | undefined {
  const ranked = elements
    .map((element) => ({ element, score: fingerprintSimilarity(fingerprint, element.fingerprint) }))
    .sort((left, right) => right.score - left.score);
  return ranked[0]?.score !== undefined && ranked[0].score >= 0.4 ? ranked[0].element : undefined;
}

function changedProperties(before: ElementSnapshot, after: ElementSnapshot): PropertyChange[] {
  const properties = new Set([
    ...Object.keys(before.styles),
    ...Object.keys(after.styles),
  ] as RelevantStyleProperty[]);
  return [...properties]
    .filter((property) => before.styles[property] !== after.styles[property])
    .sort()
    .slice(0, 20)
    .map((property) => ({
      property,
      ...(before.styles[property] === undefined ? {} : { before: before.styles[property] }),
      ...(after.styles[property] === undefined ? {} : { after: after.styles[property] }),
    }));
}

function geometryChanges(
  before: ElementSnapshot,
  after: ElementSnapshot,
  working: LayoutSnapshot,
  failing: LayoutSnapshot,
): GeometryChange[] {
  const values: Array<[GeometryChange['metric'], number, number]> = [
    ['element-width', before.geometry.width, after.geometry.width],
    ['element-height', before.geometry.height, after.geometry.height],
    ['element-left', before.geometry.left, after.geometry.left],
    ['element-right', before.geometry.right, after.geometry.right],
    [
      'right-overflow',
      Math.max(0, before.geometry.right - working.viewportWidth),
      Math.max(0, after.geometry.right - failing.viewportWidth),
    ],
    ['text-lines', before.metrics.textLineCount, after.metrics.textLineCount],
  ];
  if (before.parent !== undefined && after.parent !== undefined) {
    values.push(
      ['parent-width', before.parent.geometry.width, after.parent.geometry.width],
      ['parent-height', before.parent.geometry.height, after.parent.geometry.height],
    );
  }
  return values
    .filter(([, left, right]) => left !== right)
    .map(([metric, left, right]) => ({
      metric,
      before: left,
      after: right,
      delta: Math.round((right - left) * 10) / 10,
    }));
}
