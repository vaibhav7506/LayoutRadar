import { describe, expect, it } from 'vitest';
import type { DetectedIssue, ElementSnapshot } from '@layoutradar/shared-types';

import { rankRootCauses } from './root-cause';

describe('root-cause ranking', () => {
  it.each([
    ['fixed-width-constraint', 'authored-constraint', 'width', '700px', 'block'],
    ['flex-shrink-failure', 'flex-minimum', 'flex-shrink', '0', 'flex'],
    ['grid-track-overflow', 'grid-tracks', 'grid-template-columns', '240px 240px 240px', 'block'],
  ] as const)(
    'ranks the fixture cause first for %s',
    (failureType, expectedType, property, value, parentDisplay) => {
      const target = element(property, value, parentDisplay, failureType === 'grid-track-overflow');
      const result = rankRootCauses(issue(failureType, target), target, undefined, {
        status: 'complete',
        inspectedRuleCount: 12,
        inaccessibleStylesheetCount: 0,
        limitReached: false,
      });

      expect(result.candidates[0]).toMatchObject({
        type: expectedType,
        confidence: 'high',
      });
      expect(result.candidates[0]?.evidence[0]?.value).toContain(
        '700 px required − 620 px available',
      );
      expect(JSON.stringify(result.candidates[0])).not.toContain('sourceLine');
    },
  );

  it('labels unsupported evidence as incomplete without claiming a source', () => {
    const result = rankRootCauses(issue('horizontal-document-overflow'), undefined, undefined, {
      status: 'unavailable',
      inspectedRuleCount: 0,
      inaccessibleStylesheetCount: 2,
      limitReached: false,
    });
    expect(result.diagnosis.completeness).toBe('computed-only');
    expect(result.diagnosis.message).toContain('unavailable');
    expect(result.candidates[0]).toMatchObject({ type: 'unknown', confidence: 'low' });
  });
});

function issue(
  type: DetectedIssue['type'],
  target = element('width', '700px', 'block'),
): DetectedIssue {
  return {
    issueKey: `${type}:#target:body>main`,
    type,
    width: 639,
    severity: 'critical',
    confidence: 'high',
    title: 'Fixture failure',
    element: target.fingerprint,
    amount: 80,
    evidence: [{ label: 'Overflow', value: '80 px' }],
    likelyCause: {
      title: 'Fixture constraint',
      explanation: 'A layout constraint exceeds available space.',
      suggestedInvestigation: 'Investigate the responsible constraint.',
      properties: ['width'],
    },
  };
}

function element(
  property: 'width' | 'flex-shrink' | 'grid-template-columns',
  value: string,
  parentDisplay: string,
  grid = false,
): ElementSnapshot {
  return {
    fingerprint: {
      primarySelector: '#target',
      fallbackSelectors: ['.target'],
      tagName: 'div',
      id: 'target',
      classes: ['target'],
      ancestrySignature: 'body>main',
    },
    geometry: { x: 0, y: 0, width: 700, height: 40, top: 0, right: 700, bottom: 40, left: 0 },
    metrics: {
      scrollWidth: 700,
      scrollHeight: 40,
      clientWidth: 620,
      clientHeight: 40,
      offsetWidth: 700,
      offsetHeight: 40,
      visibleArea: 24_800,
      textLineCount: 1,
    },
    styles: { [property]: value, display: grid ? 'grid' : 'block' },
    authoredRules: [
      {
        stylesheetName: 'fixtures.css',
        selector: '.target',
        mediaQuery: '(min-width: 639px)',
        declarations: [{ property, value, important: false, overridden: false }],
      },
    ],
    parent: {
      fingerprint: {
        primarySelector: '.parent',
        fallbackSelectors: [],
        tagName: 'div',
        classes: ['parent'],
        ancestrySignature: 'body',
      },
      geometry: { x: 0, y: 0, width: 620, height: 60, top: 0, right: 620, bottom: 60, left: 0 },
      styles: { display: parentDisplay },
      contentWidth: 620,
      contentHeight: 60,
    },
    priority: 100,
  };
}
