import {
  scanHistorySessionSchema,
  type ScanHistorySession,
  type VerificationResult,
} from '@layoutradar/shared-types';

const HISTORY_KEY = 'layoutradar.history.v1';
export const MAX_HISTORY_SESSIONS = 20;
export const MAX_HISTORY_BYTES = 3_500_000;

export function boundHistorySessions(
  sessions: ScanHistorySession[],
  maximumBytes = MAX_HISTORY_BYTES,
): ScanHistorySession[] {
  const bounded = [...sessions]
    .sort((left, right) => right.completedAt.localeCompare(left.completedAt))
    .slice(0, MAX_HISTORY_SESSIONS);
  while (bounded.length > 0 && encodedBytes(bounded) > maximumBytes) bounded.pop();
  return bounded;
}

export async function loadHistory(): Promise<ScanHistorySession[]> {
  const stored = await chrome.storage.local.get(HISTORY_KEY);
  const value = stored[HISTORY_KEY];
  if (!Array.isArray(value)) return [];
  const valid = value.flatMap((session) => {
    const parsed = scanHistorySessionSchema.safeParse(session);
    return parsed.success ? [parsed.data] : [];
  });
  return boundHistorySessions(valid);
}

export async function saveHistorySession(session: ScanHistorySession): Promise<void> {
  const valid = scanHistorySessionSchema.parse(session);
  const current = await loadHistory();
  await chrome.storage.local.set({
    [HISTORY_KEY]: boundHistorySessions([valid, ...current.filter(({ id }) => id !== valid.id)]),
  });
}

export async function updateHistoryVerification(result: VerificationResult): Promise<void> {
  const current = await loadHistory();
  const updated = current.map((session) =>
    session.id !== result.scanSessionId
      ? session
      : {
          ...session,
          issues: session.issues.map((issue) =>
            issue.groupKey === result.groupKey ? { ...issue, verification: result } : issue,
          ),
        },
  );
  await chrome.storage.local.set({ [HISTORY_KEY]: boundHistorySessions(updated) });
}

export async function deleteHistorySession(id: string): Promise<void> {
  const current = await loadHistory();
  await chrome.storage.local.set({
    [HISTORY_KEY]: current.filter((session) => session.id !== id),
  });
}

export async function clearHistory(): Promise<void> {
  await chrome.storage.local.remove(HISTORY_KEY);
}

function encodedBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}
