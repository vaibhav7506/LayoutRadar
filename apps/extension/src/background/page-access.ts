import type { InspectedPage } from '@layoutradar/shared-types';

const RESTRICTED_PROTOCOLS = new Set([
  'about:',
  'chrome:',
  'chrome-extension:',
  'devtools:',
  'edge:',
  'view-source:',
]);

export function describeTab(tab: chrome.tabs.Tab): InspectedPage {
  const url = tab.url ?? '';
  const parsed = safelyParseUrl(url);
  const isStore = parsed?.hostname === 'chromewebstore.google.com';
  const restricted = parsed === undefined || RESTRICTED_PROTOCOLS.has(parsed.protocol) || isStore;

  return {
    tabId: tab.id ?? 0,
    title: (tab.title ?? 'Untitled page').slice(0, 200),
    url: url.slice(0, 4096),
    origin: parsed?.origin === 'null' || parsed === undefined ? '' : parsed.origin.slice(0, 512),
    availability: restricted ? 'restricted' : 'ready',
    ...(restricted ? { reason: 'LayoutRadar cannot inspect this browser-managed page.' } : {}),
  };
}

function safelyParseUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

export async function getActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tabs[0];
}
