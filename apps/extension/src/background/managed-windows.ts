const STORAGE_KEY = 'layoutradar.managed-windows.v1';

interface ManagedWindow {
  id: number;
  kind: 'scan' | 'verification' | 'comparison';
}

let mutation = Promise.resolve();

export function registerManagedWindow(window: ManagedWindow): Promise<void> {
  return mutate((windows) => [window, ...windows.filter(({ id }) => id !== window.id)]);
}

export function unregisterManagedWindow(id: number): Promise<void> {
  return mutate((windows) => windows.filter((window) => window.id !== id));
}

export async function recoverManagedWindows(): Promise<number> {
  const windows = await readManagedWindows();
  for (const window of windows) {
    try {
      await chrome.windows.remove(window.id);
    } catch {
      // The browser may already have removed the stale popup.
    }
  }
  await chrome.storage.session.remove(STORAGE_KEY);
  return windows.length;
}

async function mutate(
  operation: (windows: ManagedWindow[]) => Promise<ManagedWindow[]> | ManagedWindow[],
): Promise<void> {
  const next = mutation.then(async () => {
    const windows = await operation(await readManagedWindows());
    await chrome.storage.session.set({ [STORAGE_KEY]: windows });
  });
  mutation = next.catch(() => undefined);
  return next;
}

async function readManagedWindows(): Promise<ManagedWindow[]> {
  const stored = await chrome.storage.session.get(STORAGE_KEY);
  const value = stored[STORAGE_KEY];
  if (!Array.isArray(value)) return [];
  return (value as unknown[]).flatMap((candidate) => {
    if (typeof candidate !== 'object' || candidate === null) return [];
    const record = candidate as Record<string, unknown>;
    if (
      typeof record.id === 'number' &&
      ['scan', 'verification', 'comparison'].includes(String(record.kind))
    )
      return [{ id: record.id, kind: record.kind as ManagedWindow['kind'] }];
    return [];
  });
}
