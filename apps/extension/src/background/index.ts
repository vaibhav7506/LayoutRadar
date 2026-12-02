import {
  parseExtensionMessage,
  type ExtensionMessage,
  type PingResponded,
} from '@layoutradar/shared-types';

import { describeTab, getActiveTab } from './page-access';
import { ScanCoordinator } from './scan/scan-coordinator';
import { OverlayCoordinator } from './overlay-coordinator';
import { VerificationCoordinator } from './verification-coordinator';
import { scanError, type ScanCoordinatorError } from './scan/scan-error';
import { recoverManagedWindows } from './managed-windows';
import { acknowledgeContentReady } from './scan/content-readiness';

void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
const startupRecovery = recoverManagedWindows();

const scanCoordinator = new ScanCoordinator(async (message) => {
  try {
    await chrome.runtime.sendMessage(message);
  } catch {
    // A closed side panel does not invalidate the local scan operation.
  }
});
const overlayCoordinator = new OverlayCoordinator();
const verificationCoordinator = new VerificationCoordinator(async (message) => {
  try {
    await chrome.runtime.sendMessage(message);
  } catch {
    // A closed side panel does not invalidate targeted verification.
  }
});
const overlayLifecyclePorts = new Set<chrome.runtime.Port>();

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'layoutradar-overlay-lifecycle') return;
  overlayLifecyclePorts.add(port);
  port.onDisconnect.addListener(() => overlayLifecyclePorts.delete(port));
});

chrome.tabs.onRemoved.addListener((tabId) => scanCoordinator.handleTabRemoved(tabId));
chrome.windows.onRemoved.addListener((windowId) => {
  scanCoordinator.handleWindowRemoved(windowId);
  overlayCoordinator.handleWindowRemoved(windowId);
});
chrome.tabs.onUpdated.addListener((tabId, changeInfo) =>
  scanCoordinator.handleTabUpdated(tabId, changeInfo),
);

chrome.runtime.onMessage.addListener((rawMessage: unknown, sender, sendResponse) => {
  void handleMessage(rawMessage, sender).then(sendResponse);
  return true;
});

async function handleMessage(
  rawMessage: unknown,
  sender: chrome.runtime.MessageSender,
): Promise<unknown> {
  await startupRecovery;
  let message: ExtensionMessage;
  try {
    message = parseExtensionMessage(rawMessage);
  } catch {
    return undefined;
  }

  if (message.type === 'SCAN_CONTENT_READY') {
    try {
      return acknowledgeContentReady(message, sender);
    } catch (error: unknown) {
      return coordinatorProtocolError(message.requestId, scanError(error));
    }
  }

  if (sender.tab !== undefined) {
    return undefined;
  }

  if (message.type === 'GET_ACTIVE_PAGE_REQUESTED') {
    const tab = await getActiveTab();
    if (tab === undefined || tab.id === undefined) {
      return {
        type: 'PROTOCOL_ERROR',
        requestId: message.requestId,
        payload: {
          code: 'PAGE_NOT_ACCESSIBLE',
          message: 'No active browser tab is available.',
          retryable: true,
        },
      } satisfies ExtensionMessage;
    }
    return {
      type: 'ACTIVE_PAGE_RESPONDED',
      requestId: message.requestId,
      payload: describeTab(tab),
    } satisfies ExtensionMessage;
  }

  if (message.type === 'PING_ACTIVE_PAGE_REQUESTED') {
    return pingActivePage(message.requestId);
  }

  if (message.type === 'SCAN_START_REQUESTED') {
    try {
      return await scanCoordinator.start(message);
    } catch (error: unknown) {
      return coordinatorProtocolError(message.requestId, scanError(error));
    }
  }

  if (message.type === 'SCAN_CONTROL_REQUESTED') {
    try {
      return await scanCoordinator.control(message);
    } catch (error: unknown) {
      return coordinatorProtocolError(message.requestId, scanError(error));
    }
  }

  if (message.type === 'VERIFY_ISSUE_REQUESTED') {
    try {
      return await verificationCoordinator.start(message);
    } catch (error: unknown) {
      return coordinatorProtocolError(message.requestId, scanError(error));
    }
  }

  if (message.type === 'OVERLAY_SHOW_REQUESTED') {
    try {
      return await overlayCoordinator.show(message);
    } catch (error: unknown) {
      return coordinatorProtocolError(message.requestId, scanError(error));
    }
  }

  if (message.type === 'OVERLAY_CLOSE_REQUESTED') {
    try {
      return await overlayCoordinator.close(message);
    } catch (error: unknown) {
      return coordinatorProtocolError(message.requestId, scanError(error));
    }
  }

  return undefined;
}

function coordinatorProtocolError(
  requestId: string,
  error: ScanCoordinatorError,
): ExtensionMessage {
  return {
    type: 'PROTOCOL_ERROR',
    requestId,
    payload: {
      code: error.code,
      message: error.message,
      retryable: error.retryable,
    },
  };
}

async function pingActivePage(requestId: string): Promise<ExtensionMessage> {
  const tab = await getActiveTab();
  if (tab === undefined || tab.id === undefined || describeTab(tab).availability !== 'ready') {
    return protocolError(
      requestId,
      'PAGE_NOT_ACCESSIBLE',
      'Open a normal website or localhost application.',
      false,
    );
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['assets/content.js'],
    });
    const rawResponse: unknown = await chrome.tabs.sendMessage(tab.id, {
      type: 'PING_REQUESTED',
      requestId,
    } satisfies ExtensionMessage);
    const response = parseExtensionMessage(rawResponse);
    if (response.type !== 'PING_RESPONDED' || response.requestId !== requestId) {
      return protocolError(
        requestId,
        'CONTENT_SCRIPT_UNAVAILABLE',
        'The inspected page returned an unexpected response.',
        true,
      );
    }
    return response satisfies PingResponded;
  } catch {
    return protocolError(
      requestId,
      'CONTENT_SCRIPT_UNAVAILABLE',
      'LayoutRadar could not connect to this page. Reload it and try again.',
      true,
    );
  }
}

function protocolError(
  requestId: string,
  code: 'PAGE_NOT_ACCESSIBLE' | 'CONTENT_SCRIPT_UNAVAILABLE',
  message: string,
  retryable: boolean,
): ExtensionMessage {
  return { type: 'PROTOCOL_ERROR', requestId, payload: { code, message, retryable } };
}
