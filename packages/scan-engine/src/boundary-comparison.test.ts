import { describe, expect, it } from 'vitest';
import type { DetectedIssue, ElementSnapshot, LayoutSnapshot } from '@layoutradar/shared-types';

import { compareBoundary } from './boundary-comparison';

describe('boundary comparison', () => {
  it('matches the responsible element and reports style and geometry changes', () => {
    const beforeElement = element(638, 600, 'auto');
    const afterElement = element(639, 700, '700px');
    const issue: DetectedIssue = {
      issueKey: 'fixed-width-constraint:#target:body>main',
      type: 'fixed-width-constraint',
      width: 639,
      severity: 'critical',
      confidence: 'high',
      title: 'Rigid width exceeds available space',
      element: afterElement.fingerprint,
      amount: 61,
      evidence: [{ label: 'Rigid constraint', value: '700 px' }],
      likelyCause: {
        title: 'A pixel width is larger than its parent',
        explanation: 'The element cannot fit.',
        suggestedInvestigation: 'Investigate whether this width should adapt.',
        properties: ['width'],
      },
    };

    const comparison = compareBoundary(
      issue,
      snapshot(638, beforeElement),
      snapshot(639, afterElement),
    );

    expect(comparison).toMatchObject({ workingWidth: 638, failingWidth: 639 });
    expect(comparison?.changedProperties).toContainEqual({
      property: 'width',
      before: 'auto',
      after: '700px',
    });
    expect(comparison?.geometryChanges).toContainEqual({
      metric: 'element-width',
      before: 600,
      after: 700,
      delta: 100,
    });
  });
});

function element(viewportWidth: number, width: number, declaredWidth: string): ElementSnapshot {
  return {
    fingerprint: {
      primarySelector: '#target',
      fallbackSelectors: ['div.target'],
      tagName: 'div',
      id: 'target',
      classes: ['target'],
      ancestrySignature: 'body>main',
    },
    geometry: {
      x: 0,
      y: 0,
      width,
      height: 40,
      top: 0,
      right: width,
      bottom: 40,
      left: 0,
    },
    metrics: {
      scrollWidth: width,
      scrollHeight: 40,
      clientWidth: Math.min(width, viewportWidth),
      clientHeight: 40,
      offsetWidth: width,
      offsetHeight: 40,
      visibleArea: Math.min(width, viewportWidth) * 40,
      textLineCount: 1,
    },
    styles: { width: declaredWidth },
    authoredRules: [],
    parent: {
      fingerprint: {
        primarySelector: 'main',
        fallbackSelectors: [],
        tagName: 'main',
        classes: [],
        ancestrySignature: 'body',
      },
      geometry: {
        x: 0,
        y: 0,
        width: viewportWidth,
        height: 100,
        top: 0,
        right: viewportWidth,
        bottom: 100,
        left: 0,
      },
      styles: { display: 'block' },
      contentWidth: viewportWidth,
      contentHeight: 100,
    },
    priority: 100,
  };
}

function snapshot(viewportWidth: number, target: ElementSnapshot): LayoutSnapshot {
  return {
    sessionId: '11111111-1111-4111-8111-111111111111',
    viewportWidth,
    viewportHeight: 800,
    documentScrollWidth: Math.max(viewportWidth, target.geometry.width),
    documentScrollHeight: 800,
    candidateElementCount: 1,
    visitedElementCount: 1,
    sampled: false,
    styleSourceDiscovery: {
      status: 'complete',
      inspectedRuleCount: 0,
      inaccessibleStylesheetCount: 0,
      limitReached: false,
    },
    elements: [target],
  };
}
