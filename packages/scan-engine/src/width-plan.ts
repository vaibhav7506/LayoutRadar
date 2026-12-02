import type { ScanConfiguration } from '@layoutradar/shared-types';

export const PRECISION_STEPS: Record<ScanConfiguration['precision'], number> = {
  fast: 16,
  balanced: 8,
  precise: 2,
};

export function buildWidthPlan(
  configuration: Pick<ScanConfiguration, 'minimumWidth' | 'maximumWidth' | 'precision'>,
): number[] {
  const step = PRECISION_STEPS[configuration.precision];
  const widths: number[] = [];

  for (let width = configuration.minimumWidth; width <= configuration.maximumWidth; width += step) {
    widths.push(width);
  }

  if (widths.at(-1) !== configuration.maximumWidth) widths.push(configuration.maximumWidth);
  return widths;
}
