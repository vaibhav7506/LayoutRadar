import type { ScanErrorCode } from '@layoutradar/shared-types';

export class ScanCoordinatorError extends Error {
  constructor(
    readonly code: ScanErrorCode,
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'ScanCoordinatorError';
  }
}

export function scanError(
  value: unknown,
  fallbackCode: ScanErrorCode = 'SNAPSHOT_INVALID',
): ScanCoordinatorError {
  return value instanceof ScanCoordinatorError
    ? value
    : new ScanCoordinatorError(
        fallbackCode,
        value instanceof Error
          ? value.message
          : 'The scan stopped after an unexpected local error.',
        true,
      );
}
