import { describe, expect, it } from 'vitest';

import type { ElementSnapshot, LayoutSnapshot, ParentEvidence } from '@layoutradar/shared-types';

import { detectLayoutFailures } from './detectors';

function element(overrides: Partial<ElementSnapshot> = {}): ElementSnapshot {
  return {
    fingerprint: {
      primarySelector: '.target',
      fallbackSelectors: ['div.target'],
      tagName: 'div',
      classes: ['target'],
      ancestrySignature: 'html>body>main',
    },
    geometry: { x: 0, y: 0, width: 300, height: 40, top: 0, right: 300, bottom: 40, left: 0 },
    metrics: {
      scrollWidth: 300,
      scrollHeight: 40,
      clientWidth: 300,
      clientHeight: 40,
      offsetWidth: 300,
      offsetHeight: 40,
      visibleArea: 12_000,
      textLineCount: 0,
    },
    styles: { display: 'block', position: 'static', transform: 'none', overflow: 'visible' },
    authoredRules: [],
    priority: 100,
    ...overrides,
  };
}

function snapshot(
  elements: ElementSnapshot[],
  overrides: Partial<LayoutSnapshot> = {},
): LayoutSnapshot {
  return {
    sessionId: 'a9fdbf28-b66e-4f5d-9272-f09c9de9a09e',
    viewportWidth: 320,
    viewportHeight: 900,
    documentScrollWidth: 320,
    documentScrollHeight: 1200,
    candidateElementCount: elements.length,
    visitedElementCount: elements.length,
    sampled: false,
    styleSourceDiscovery: {
      status: 'complete',
      inspectedRuleCount: 0,
      inaccessibleStylesheetCount: 0,
      limitReached: false,
    },
    elements,
    ...overrides,
  };
}

describe('core layout detectors', () => {
  it('localizes horizontal document overflow', () => {
    const target = element({
      geometry: { x: 0, y: 0, width: 360, height: 40, top: 0, right: 360, bottom: 40, left: 0 },
    });
    expect(detectLayoutFailures(snapshot([target], { documentScrollWidth: 360 }))[0]).toMatchObject(
      { type: 'horizontal-document-overflow', amount: 40 },
    );
  });

  it('detects a clipped child escaping its parent', () => {
    const target = element({
      geometry: { x: 0, y: 0, width: 340, height: 40, top: 0, right: 340, bottom: 40, left: 0 },
      parent: {
        fingerprint: {
          primarySelector: '.parent',
          fallbackSelectors: [],
          tagName: 'div',
          classes: ['parent'],
          ancestrySignature: 'html>body',
        },
        geometry: { x: 0, y: 0, width: 300, height: 50, top: 0, right: 300, bottom: 50, left: 0 },
        styles: { overflow: 'hidden', display: 'block' },
        contentWidth: 300,
        contentHeight: 50,
      },
    });
    expect(
      detectLayoutFailures(snapshot([target])).some((issue) => issue.type === 'element-escape'),
    ).toBe(true);
  });

  it('detects fixed, flex, and grid constraints', () => {
    const parent: ParentEvidence = {
      fingerprint: {
        primarySelector: '.parent',
        fallbackSelectors: [],
        tagName: 'div',
        classes: ['parent'],
        ancestrySignature: 'html>body',
      },
      geometry: { x: 0, y: 0, width: 280, height: 60, top: 0, right: 280, bottom: 60, left: 0 },
      styles: { overflow: 'visible', display: 'flex' },
      contentWidth: 280,
      contentHeight: 60,
    };
    const fixed = element({
      styles: {
        display: 'block',
        width: '340px',
        'min-width': '340px',
        'flex-shrink': '0',
        transform: 'none',
      },
      geometry: { x: 0, y: 0, width: 340, height: 40, top: 0, right: 340, bottom: 40, left: 0 },
      parent,
    });
    const grid = element({
      fingerprint: {
        primarySelector: '.grid',
        fallbackSelectors: [],
        tagName: 'div',
        classes: ['grid'],
        ancestrySignature: 'html>body',
      },
      styles: {
        display: 'grid',
        'grid-template-columns': '140px 140px 140px',
        'column-gap': '20px',
        transform: 'none',
      },
      metrics: { ...element().metrics, clientWidth: 320, scrollWidth: 460 },
    });
    const types = detectLayoutFailures(snapshot([fixed, grid])).map((issue) => issue.type);
    expect(types).toEqual(
      expect.arrayContaining([
        'fixed-width-constraint',
        'flex-shrink-failure',
        'grid-track-overflow',
      ]),
    );
  });

  it('detects clipped text but excludes intentional ellipsis', () => {
    const clipped = element({
      fingerprint: {
        primarySelector: '.clip',
        fallbackSelectors: [],
        tagName: 'button',
        classes: ['clip'],
        ancestrySignature: 'html>body',
      },
      metrics: { ...element().metrics, clientWidth: 80, scrollWidth: 120, textLineCount: 1 },
      styles: {
        display: 'block',
        overflow: 'hidden',
        'overflow-x': 'hidden',
        'text-overflow': 'clip',
        'white-space': 'nowrap',
        transform: 'none',
      },
    });
    const ellipsis = element({
      fingerprint: {
        primarySelector: '.ellipsis',
        fallbackSelectors: [],
        tagName: 'button',
        classes: ['ellipsis'],
        ancestrySignature: 'html>body',
      },
      metrics: { ...element().metrics, clientWidth: 80, scrollWidth: 120, textLineCount: 1 },
      styles: {
        display: 'block',
        overflow: 'hidden',
        'overflow-x': 'hidden',
        'text-overflow': 'ellipsis',
        'white-space': 'nowrap',
        transform: 'none',
      },
    });
    const issues = detectLayoutFailures(snapshot([clipped, ellipsis]));
    expect(
      issues.some(
        (issue) => issue.type === 'text-clipping' && issue.element.primarySelector === '.clip',
      ),
    ).toBe(true);
    expect(
      issues.some(
        (issue) => issue.type === 'text-clipping' && issue.element.primarySelector === '.ellipsis',
      ),
    ).toBe(false);
  });

  it('detects compact controls wrapping but not normal paragraphs', () => {
    const button = element({
      fingerprint: {
        primarySelector: 'button',
        fallbackSelectors: [],
        tagName: 'button',
        classes: [],
        ancestrySignature: 'html>body',
      },
      metrics: { ...element().metrics, textLineCount: 2 },
    });
    const paragraph = element({
      fingerprint: {
        primarySelector: 'p',
        fallbackSelectors: [],
        tagName: 'p',
        classes: [],
        ancestrySignature: 'html>body',
      },
      metrics: { ...element().metrics, textLineCount: 3 },
    });
    const issues = detectLayoutFailures(snapshot([button, paragraph]));
    expect(issues.filter((issue) => issue.type === 'compact-control-wrap')).toHaveLength(1);
  });
});
