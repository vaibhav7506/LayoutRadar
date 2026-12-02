import { describe, expect, it } from 'vitest';

import { describeTab } from './page-access';

describe('active page classification', () => {
  it('allows ordinary HTTP pages without granting host access', () => {
    expect(
      describeTab({
        id: 42,
        title: 'Pricing',
        url: 'http://localhost:5173/pricing?plan=team',
        index: 0,
        pinned: false,
        highlighted: true,
        active: true,
        windowId: 1,
        frozen: false,
        incognito: false,
        selected: true,
        discarded: false,
        autoDiscardable: true,
        groupId: -1,
      }),
    ).toMatchObject({
      tabId: 42,
      origin: 'http://localhost:5173',
      availability: 'ready',
    });
  });

  it.each([
    'chrome://settings',
    'edge://settings',
    'https://chromewebstore.google.com/detail/example',
  ])('rejects browser-managed page %s', (url) => {
    expect(
      describeTab({
        id: 7,
        url,
        index: 0,
        pinned: false,
        highlighted: true,
        active: true,
        windowId: 1,
        frozen: false,
        incognito: false,
        selected: true,
        discarded: false,
        autoDiscardable: true,
        groupId: -1,
      }),
    ).toMatchObject({ availability: 'restricted' });
  });
});
