import { describe, expect, it } from 'vitest';
import type { DetectedIssue } from '@layoutradar/shared-types';

import {
  boundaryProbe,
  buildWidthMap,
  groupFailureRanges,
  issueGroupingKey,
  unresolvedBoundaryIntervals,
  type IssueObservation,
} from './adaptive-boundary';

const issue = (issueKey: string, severity: 'warning' | 'critical' = 'warning') => ({
  issueKey,
  severity,
});

describe('adaptive boundary search', () => {
  it('narrows a known 639 px fixture boundary without scanning every width', () => {
    const observations: IssueObservation[] = [
      { width: 632, issues: [] },
      { width: 640, issues: [issue('overflow')] },
    ];
    let probes = 0;
    while (true) {
      const interval = unresolvedBoundaryIntervals(observations)[0];
      if (interval === undefined) break;
      const width = boundaryProbe(interval);
      observations.push({ width, issues: width >= 639 ? [issue('overflow')] : [] });
      probes += 1;
    }
    expect(observations.some(({ width }) => width === 639)).toBe(true);
    expect(groupFailureRanges('overflow', observations)[0]).toMatchObject({
      startWidth: 639,
      firstFailingWidth: 639,
      lastWorkingWidth: 638,
    });
    expect(probes).toBe(3);
  });

  it('groups consecutive failures and preserves separate ranges', () => {
    const observations = [
      { width: 1, issues: [] },
      { width: 2, issues: [issue('a')] },
      { width: 3, issues: [issue('a')] },
      { width: 4, issues: [] },
      { width: 5, issues: [issue('a')] },
      { width: 6, issues: [] },
    ];
    expect(groupFailureRanges('a', observations)).toEqual([
      { startWidth: 2, endWidth: 3, firstFailingWidth: 2, lastWorkingWidth: 1 },
      { startWidth: 5, endWidth: 5, firstFailingWidth: 5, lastWorkingWidth: 4 },
    ]);
  });

  it('does not merge distinct issue identities', () => {
    const observations = [
      { width: 320, issues: [issue('a')] },
      { width: 321, issues: [issue('a'), issue('b')] },
      { width: 322, issues: [issue('b')] },
    ];
    expect(groupFailureRanges('a', observations)[0]).toMatchObject({
      startWidth: 320,
      endWidth: 321,
    });
    expect(groupFailureRanges('b', observations)[0]).toMatchObject({
      startWidth: 321,
      endWidth: 322,
    });
  });

  it('builds stable passing, warning, and failing width-map segments', () => {
    expect(
      buildWidthMap(320, 330, [
        { groupKey: 'a', severity: 'warning', ranges: [{ startWidth: 322, endWidth: 324 }] },
        { groupKey: 'b', severity: 'critical', ranges: [{ startWidth: 324, endWidth: 326 }] },
      ]),
    ).toEqual([
      { startWidth: 320, endWidth: 321, state: 'passing', issueGroupKeys: [] },
      { startWidth: 322, endWidth: 323, state: 'warning', issueGroupKeys: ['a'] },
      { startWidth: 324, endWidth: 324, state: 'failing', issueGroupKeys: ['a', 'b'] },
      { startWidth: 325, endWidth: 326, state: 'failing', issueGroupKeys: ['b'] },
      { startWidth: 327, endWidth: 330, state: 'passing', issueGroupKeys: [] },
    ]);
  });

  it('finds both fixture edges and reproduces stable results with sparse probes', () => {
    const scan = () => {
      const observations: IssueObservation[] = [];
      for (let width = 600; width <= 720; width += 8) {
        observations.push({
          width,
          issues: width >= 639 && width <= 700 ? [issue('fixture')] : [],
        });
      }
      while (true) {
        const interval = unresolvedBoundaryIntervals(observations)[0];
        if (interval === undefined) break;
        const width = boundaryProbe(interval);
        observations.push({
          width,
          issues: width >= 639 && width <= 700 ? [issue('fixture')] : [],
        });
      }
      return { ranges: groupFailureRanges('fixture', observations), probes: observations.length };
    };
    expect(scan()).toEqual(scan());
    expect(scan().ranges).toEqual([
      { startWidth: 639, endWidth: 700, firstFailingWidth: 639, lastWorkingWidth: 638 },
    ]);
    expect(scan().probes).toBeLessThan(121);
  });

  it('uses root-cause and evidence shape to avoid merging semantic variants', () => {
    const base = {
      issueKey: 'overflow:#target:body>main',
      likelyCause: { title: 'Rigid width', properties: ['width'] },
      evidence: [{ label: 'Outside viewport' }],
    } as DetectedIssue;
    const variant = {
      ...base,
      likelyCause: { ...base.likelyCause, title: 'Intrinsic minimum' },
    };
    expect(issueGroupingKey(base)).not.toBe(issueGroupingKey(variant));
  });
});
