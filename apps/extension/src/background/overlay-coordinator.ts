import { compensateOuterSize } from '@layoutradar/scan-engine';
import {
  parseExtensionMessage,
  type ExtensionMessage,
  type OverlayCloseRequested,
  type OverlayRenderPayload,
  type OverlayShowRequested,
} from '@layoutradar/shared-types';

import { ScanCoordinatorError } from './scan/scan-error';
import { waitForTabComplete } from './scan/scan-window';
import { registerManagedWindow, unregisterManagedWindow } from './managed-windows';

interface OverlaySession {
  sessionId: string;
  sourceUrl: string;
  windowId: number;
  tabId: number;
}

export class OverlayCoordinator {
  private active: OverlaySession | undefined;

  async show(message: OverlayShowRequested): Promise<ExtensionMessage> {
    const payload = message.payload;
    await requireOriginAccess(payload.sourceUrl);
    const session = await this.ensureWindow(payload);
    await this.resizeAndRender(session, payload);
    return {
      type: 'OVERLAY_RENDERED',
      requestId: message.requestId,
      payload: {
        sessionId: payload.sessionId,
        viewportWidth: payload.targetWidth,
        viewportHeight: payload.viewportHeight,
      },
    };
  }

  async close(message: OverlayCloseRequested): Promise<ExtensionMessage> {
    const session = this.active;
    if (session?.sessionId === message.payload.sessionId) {
      try {
        await sendToPage(session.tabId, message);
      } catch {
        // The inspection page may already be gone.
      }
      try {
        await chrome.windows.remove(session.windowId);
      } catch {
        // The user may already have closed it.
      }
      this.active = undefined;
      await unregisterManagedWindow(session.windowId);
    }
    return {
      type: 'OVERLAY_CLOSED',
      requestId: message.requestId,
      payload: { sessionId: message.payload.sessionId },
    };
  }

  handleWindowRemoved(windowId: number): void {
    if (this.active?.windowId === windowId) {
      this.active = undefined;
      void unregisterManagedWindow(windowId);
    }
  }

  private async ensureWindow(payload: OverlayRenderPayload): Promise<OverlaySession> {
    const active = this.active;
    if (active !== undefined && active.sourceUrl === payload.sourceUrl) {
      try {
        await chrome.windows.get(active.windowId);
        active.sessionId = payload.sessionId;
        return active;
      } catch {
        this.active = undefined;
      }
    }
    if (active !== undefined) {
      try {
        await chrome.windows.remove(active.windowId);
      } catch {
        // Ignore an already-closed prior inspection window.
      }
    }
    const created = await chrome.windows.create({
      url: payload.sourceUrl,
      type: 'popup',
      focused: true,
      width: payload.targetWidth + 24,
      height: payload.viewportHeight + 96,
    });
    if (created?.id === undefined) {
      throw new ScanCoordinatorError(
        'SCAN_WINDOW_BLOCKED',
        'Chrome could not create the comparison window.',
        true,
      );
    }
    const tab = created.tabs?.[0] ?? (await chrome.tabs.query({ windowId: created.id }))[0];
    if (tab?.id === undefined) {
      await chrome.windows.remove(created.id);
      throw new ScanCoordinatorError(
        'SCAN_WINDOW_BLOCKED',
        'Chrome created a comparison window without an accessible tab.',
        true,
      );
    }
    await waitForTabComplete(tab.id, new AbortController().signal);
    const loaded = await chrome.tabs.get(tab.id);
    if (loaded.url !== payload.sourceUrl) {
      await chrome.windows.remove(created.id);
      throw new ScanCoordinatorError(
        'PAGE_NAVIGATED',
        'The comparison page redirected, so LayoutRadar did not add an overlay.',
        true,
      );
    }
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['assets/content.js'],
    });
    const session = {
      sessionId: payload.sessionId,
      sourceUrl: payload.sourceUrl,
      windowId: created.id,
      tabId: tab.id,
    };
    await registerManagedWindow({ id: created.id, kind: 'comparison' });
    this.active = session;
    return session;
  }

  private async resizeAndRender(
    session: OverlaySession,
    payload: OverlayRenderPayload,
  ): Promise<void> {
    let windowInfo = await chrome.windows.get(session.windowId);
    let viewportWidth = windowInfo.width ?? payload.targetWidth + 24;
    let viewportHeight = windowInfo.height ?? payload.viewportHeight + 96;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const outerWidth = windowInfo.width ?? payload.targetWidth + 24;
      const outerHeight = windowInfo.height ?? payload.viewportHeight + 96;
      await chrome.windows.update(session.windowId, {
        ...compensateOuterSize({
          targetViewportWidth: payload.targetWidth,
          targetViewportHeight: payload.viewportHeight,
          currentViewportWidth: viewportWidth,
          currentViewportHeight: viewportHeight,
          currentOuterWidth: outerWidth,
          currentOuterHeight: outerHeight,
        }),
        focused: true,
      });
      const response = await sendToPage(session.tabId, {
        type: 'OVERLAY_RENDER_REQUESTED',
        requestId: crypto.randomUUID(),
        payload,
      });
      if (response.type !== 'OVERLAY_RENDERED') {
        throw new Error('The comparison page returned an unexpected overlay response.');
      }
      viewportWidth = response.payload.viewportWidth;
      viewportHeight = response.payload.viewportHeight;
      if (
        Math.abs(viewportWidth - payload.targetWidth) <= 1 &&
        Math.abs(viewportHeight - payload.viewportHeight) <= 1
      )
        return;
      windowInfo = await chrome.windows.get(session.windowId);
    }
    throw new ScanCoordinatorError(
      'SNAPSHOT_INVALID',
      `Chrome could not establish the ${payload.targetWidth} px comparison viewport.`,
      true,
    );
  }
}

async function sendToPage(tabId: number, message: ExtensionMessage): Promise<ExtensionMessage> {
  const raw: unknown = await chrome.tabs.sendMessage(tabId, message);
  return parseExtensionMessage(raw);
}

async function requireOriginAccess(sourceUrl: string): Promise<void> {
  const url = new URL(sourceUrl);
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new ScanCoordinatorError('PAGE_NOT_ACCESSIBLE', 'This page cannot be inspected.', false);
  }
  if (!(await chrome.permissions.contains({ origins: [`${url.origin}/*`] }))) {
    throw new ScanCoordinatorError(
      'PERMISSION_DENIED',
      'Site access is required to open the comparison window.',
      true,
    );
  }
}
