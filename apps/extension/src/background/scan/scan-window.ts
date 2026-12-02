import { ScanCoordinatorError } from './scan-error';

export async function createScanWindow(options: {
  sourceUrl: string;
  minimumWidth: number;
  viewportHeight: number;
}): Promise<chrome.windows.Window> {
  try {
    const created = await chrome.windows.create({
      url: options.sourceUrl,
      type: 'popup',
      focused: false,
      width: options.minimumWidth + 24,
      height: options.viewportHeight + 96,
    });
    if (created !== undefined) return created;
  } catch {
    // Converted below to a stable user-facing error without exposing browser internals.
  }
  throw new ScanCoordinatorError(
    'SCAN_WINDOW_BLOCKED',
    'Chrome could not create the temporary scan window. Retrying is safe.',
    true,
  );
}

export async function waitForTabComplete(tabId: number, signal: AbortSignal): Promise<void> {
  const tab = await chrome.tabs.get(tabId);
  if (tab.status === 'complete') return;

  await new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timeout);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      signal.removeEventListener('abort', onAbort);
      if (error === undefined) resolve();
      else reject(error);
    };
    const onUpdated = (updatedTabId: number, info: chrome.tabs.OnUpdatedInfo) => {
      if (updatedTabId === tabId && info.status === 'complete') finish();
    };
    const onAbort = () => finish(new Error('Scan aborted.'));
    const timeout = setTimeout(
      () =>
        finish(
          new ScanCoordinatorError(
            'PAGE_LOAD_TIMEOUT',
            'The scan page did not finish loading within 20 seconds.',
            true,
          ),
        ),
      20_000,
    );

    chrome.tabs.onUpdated.addListener(onUpdated);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}
