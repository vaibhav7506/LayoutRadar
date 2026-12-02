import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  recoverManagedWindows,
  registerManagedWindow,
  unregisterManagedWindow,
} from './managed-windows';

afterEach(() => vi.unstubAllGlobals());

describe('managed window recovery', () => {
  it('persists active windows, unregisters completed windows, and closes stale windows', async () => {
    const storage = new Map<string, unknown>();
    const removeWindow = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('chrome', {
      storage: {
        session: {
          get: vi.fn((key: string) => Promise.resolve({ [key]: storage.get(key) })),
          set: vi.fn((value: Record<string, unknown>) => {
            for (const [key, stored] of Object.entries(value)) storage.set(key, stored);
            return Promise.resolve();
          }),
          remove: vi.fn((key: string) => Promise.resolve(storage.delete(key))),
        },
      },
      windows: { remove: removeWindow },
    });

    await registerManagedWindow({ id: 12, kind: 'scan' });
    await registerManagedWindow({ id: 13, kind: 'comparison' });
    await unregisterManagedWindow(12);
    expect(await recoverManagedWindows()).toBe(1);
    expect(removeWindow).toHaveBeenCalledWith(13);
    expect(storage.size).toBe(0);
  });
});
