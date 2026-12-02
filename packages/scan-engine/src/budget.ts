import type { ScanBudget, ScanConfiguration } from '@layoutradar/shared-types';

export function budgetForScan(configuration: ScanConfiguration): ScanBudget {
  const elementLimit =
    configuration.precision === 'fast' ? 400 : configuration.precision === 'balanced' ? 280 : 160;
  return {
    maxVisitedElements: 5_000,
    maxElementsPerWidth: elementLimit,
    maxTextElementsPerWidth: Math.min(160, Math.round(elementLimit * 0.45)),
    maxStyleRulesPerIssue: 20,
    settleTimeoutMs: configuration.settleTimeoutMs,
  };
}
