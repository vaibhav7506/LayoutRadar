import type { VerificationResult, VerificationTarget } from '@layoutradar/shared-types';

export function classifyVerification(input: {
  target: VerificationTarget;
  afterRanges: VerificationResult['afterRanges'];
  afterAmount?: number;
  relatedFailureFound: boolean;
  testedWidthCount: number;
  verificationMinimumWidth: number;
  verificationMaximumWidth: number;
  completedAt?: string;
}): VerificationResult {
  const beforeSpan = totalSpan(input.target.originalRanges);
  const afterSpan = totalSpan(input.afterRanges);
  const beforeAmount = input.target.originalAmount;
  const afterAmount = input.afterAmount;
  let status: VerificationResult['status'];

  if (input.afterRanges.length === 0) {
    status = input.relatedFailureFound ? 'changed' : 'fixed';
  } else {
    const spanDelta = afterSpan - beforeSpan;
    const amountDelta =
      beforeAmount === undefined || afterAmount === undefined ? 0 : afterAmount - beforeAmount;
    const meaningfulSpan = Math.abs(spanDelta) >= Math.max(2, Math.round(beforeSpan * 0.05));
    const meaningfulAmount = Math.abs(amountDelta) >= Math.max(1, (beforeAmount ?? 0) * 0.05);
    const improved = (meaningfulSpan && spanDelta < 0) || (meaningfulAmount && amountDelta < 0);
    const regressed = (meaningfulSpan && spanDelta > 0) || (meaningfulAmount && amountDelta > 0);
    if (improved && !regressed) {
      status = 'improved';
    } else if (regressed && !improved) {
      status = 'regressed';
    } else {
      status = 'still-failing';
    }
  }

  const evidence = [
    `Verification range: ${input.verificationMinimumWidth}–${input.verificationMaximumWidth} px`,
    `Failure span: ${beforeSpan} px before → ${afterSpan === 0 ? 'none' : `${afterSpan} px`} after`,
    beforeAmount === undefined
      ? 'Original failure amount was unavailable.'
      : `Failure amount: ${round(beforeAmount)} px before → ${afterAmount === undefined ? 'none' : `${round(afterAmount)} px`} after`,
    `Tested ${input.testedWidthCount} widths with 1 px boundary narrowing.`,
  ];
  if (status === 'changed') {
    evidence.push(
      'The original detector no longer matched, but a related failure affects the same element.',
    );
  }

  return {
    verificationId: input.target.verificationId,
    scanSessionId: input.target.scanSessionId,
    groupKey: input.target.groupKey,
    status,
    verificationMinimumWidth: input.verificationMinimumWidth,
    verificationMaximumWidth: input.verificationMaximumWidth,
    testedWidthCount: input.testedWidthCount,
    beforeRanges: input.target.originalRanges,
    afterRanges: input.afterRanges,
    ...(beforeAmount === undefined ? {} : { beforeAmount }),
    ...(afterAmount === undefined ? {} : { afterAmount }),
    completedAt: input.completedAt ?? new Date().toISOString(),
    evidence,
  };
}

function totalSpan(ranges: Array<{ startWidth: number; endWidth: number }>): number {
  return ranges.reduce((sum, range) => sum + range.endWidth - range.startWidth + 1, 0);
}
function round(value: number): number {
  return Math.round(value * 10) / 10;
}
