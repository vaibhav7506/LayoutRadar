import type { DetectedIssue, FailureRange, WidthMapSegment } from '@layoutradar/shared-types';

export interface IssueObservation {
  width: number;
  issues: readonly Pick<DetectedIssue, 'issueKey' | 'severity'>[];
}

export interface BoundaryInterval {
  issueKey: string;
  lowerWidth: number;
  upperWidth: number;
  lowerFailing: boolean;
  upperFailing: boolean;
}

/** Stable semantic identity: detector + element + evidence shape + cause candidate. */
export function issueGroupingKey(issue: DetectedIssue): string {
  const semanticSignature = [
    issue.likelyCause.title,
    [...issue.likelyCause.properties].sort().join(','),
    issue.evidence
      .map(({ label }) => label)
      .sort()
      .join(','),
  ].join('|');
  return `${issue.issueKey.slice(0, 1_470)}|g:${stableHash(semanticSignature)}`;
}

/** Returns every observed pass/fail transition that is not yet known to 1 CSS px. */
export function unresolvedBoundaryIntervals(
  observations: readonly IssueObservation[],
): BoundaryInterval[] {
  const ordered = uniqueOrdered(observations);
  const intervals: BoundaryInterval[] = [];
  for (let index = 1; index < ordered.length; index += 1) {
    const lower = ordered[index - 1];
    const upper = ordered[index];
    if (lower === undefined || upper === undefined || upper.width - lower.width <= 1) continue;
    const lowerKeys = new Set(lower.issues.map(({ issueKey }) => issueKey));
    const upperKeys = new Set(upper.issues.map(({ issueKey }) => issueKey));
    for (const issueKey of new Set([...lowerKeys, ...upperKeys])) {
      const lowerFailing = lowerKeys.has(issueKey);
      const upperFailing = upperKeys.has(issueKey);
      if (lowerFailing !== upperFailing) {
        intervals.push({
          issueKey,
          lowerWidth: lower.width,
          upperWidth: upper.width,
          lowerFailing,
          upperFailing,
        });
      }
    }
  }
  return intervals.sort(
    (left, right) =>
      right.upperWidth - right.lowerWidth - (left.upperWidth - left.lowerWidth) ||
      left.lowerWidth - right.lowerWidth ||
      left.issueKey.localeCompare(right.issueKey),
  );
}

export function boundaryProbe(interval: BoundaryInterval): number {
  return Math.floor((interval.lowerWidth + interval.upperWidth) / 2);
}

export function groupFailureRanges(
  issueKey: string,
  observations: readonly IssueObservation[],
): FailureRange[] {
  const ordered = uniqueOrdered(observations);
  const ranges: FailureRange[] = [];
  let startIndex: number | undefined;

  for (let index = 0; index <= ordered.length; index += 1) {
    const failing = ordered[index]?.issues.some((issue) => issue.issueKey === issueKey) ?? false;
    if (failing && startIndex === undefined) startIndex = index;
    if ((!failing || index === ordered.length) && startIndex !== undefined) {
      const first = ordered[startIndex];
      const last = ordered[index - 1];
      if (first !== undefined && last !== undefined) {
        const previous = ordered[startIndex - 1];
        ranges.push({
          startWidth: first.width,
          endWidth: last.width,
          firstFailingWidth: first.width,
          ...(previous === undefined ? {} : { lastWorkingWidth: previous.width }),
        });
      }
      startIndex = undefined;
    }
  }
  return ranges;
}

export function buildWidthMap(
  minimumWidth: number,
  maximumWidth: number,
  issueRanges: ReadonlyArray<{
    groupKey: string;
    severity: DetectedIssue['severity'];
    ranges: readonly Pick<FailureRange, 'startWidth' | 'endWidth'>[];
  }>,
): WidthMapSegment[] {
  const boundaries = new Set([minimumWidth, maximumWidth + 1]);
  for (const group of issueRanges) {
    for (const range of group.ranges) {
      boundaries.add(range.startWidth);
      boundaries.add(Math.min(maximumWidth + 1, range.endWidth + 1));
    }
  }
  const points = [...boundaries].sort((left, right) => left - right);
  const segments: WidthMapSegment[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const startWidth = points[index];
    const next = points[index + 1];
    if (startWidth === undefined || next === undefined || startWidth > maximumWidth) continue;
    const active = issueRanges.filter((group) =>
      group.ranges.some((range) => range.startWidth <= startWidth && range.endWidth >= startWidth),
    );
    segments.push({
      startWidth,
      endWidth: Math.min(maximumWidth, next - 1),
      state: active.some(({ severity }) => severity === 'critical')
        ? 'failing'
        : active.length > 0
          ? 'warning'
          : 'passing',
      issueGroupKeys: active.map(({ groupKey }) => groupKey).sort(),
    });
  }
  return segments;
}

function uniqueOrdered(observations: readonly IssueObservation[]): IssueObservation[] {
  return [
    ...new Map(observations.map((observation) => [observation.width, observation])).values(),
  ].sort((left, right) => left.width - right.width);
}

function stableHash(value: string): string {
  let hash = 2_166_136_261;
  for (const character of value) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16_777_619);
  }
  return (hash >>> 0).toString(36);
}
