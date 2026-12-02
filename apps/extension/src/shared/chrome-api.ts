import {
  parseExtensionMessage,
  type InspectedPage,
  type ExtensionMessage,
  type LayoutRadarSettings,
  type OverlayRenderPayload,
  type PingResponded,
  type ScanConfiguration,
  type ScanControlRequested,
  type VerificationTarget,
} from '@layoutradar/shared-types';

export async function getActivePage(): Promise<InspectedPage> {
  const requestId = crypto.randomUUID();
  const raw: unknown = await chrome.runtime.sendMessage({
    type: 'GET_ACTIVE_PAGE_REQUESTED',
    requestId,
  });
  const response = parseExtensionMessage(raw);
  if (!('requestId' in response) || response.requestId !== requestId)
    throw new Error('Response did not match the request.');
  if (response.type === 'PROTOCOL_ERROR') throw new Error(response.payload.message);
  if (response.type !== 'ACTIVE_PAGE_RESPONDED')
    throw new Error('Unexpected active-page response.');
  return response.payload;
}

export async function pingActivePage(): Promise<PingResponded['payload']> {
  const requestId = crypto.randomUUID();
  const raw: unknown = await chrome.runtime.sendMessage({
    type: 'PING_ACTIVE_PAGE_REQUESTED',
    requestId,
  });
  const response = parseExtensionMessage(raw);
  if (!('requestId' in response) || response.requestId !== requestId)
    throw new Error('Response did not match the request.');
  if (response.type === 'PROTOCOL_ERROR') throw new Error(response.payload.message);
  if (response.type !== 'PING_RESPONDED') throw new Error('Unexpected page response.');
  return response.payload;
}

export async function requestSiteAccess(url: string): Promise<boolean> {
  return chrome.permissions.request({ origins: [originPattern(url)] });
}

export async function startScan(
  page: InspectedPage,
  settings: LayoutRadarSettings,
  sessionId: string,
): Promise<void> {
  const configuration: ScanConfiguration = {
    minimumWidth: settings.minimumWidth,
    maximumWidth: settings.maximumWidth,
    viewportHeight: settings.viewportHeight,
    precision: settings.precision,
    freezeMotion: settings.freezeMotion,
    waitForFonts: settings.waitForFonts,
    keepScanWindowOpen: settings.keepScanWindowOpen,
    settleTimeoutMs: 3_000,
  };
  const requestId = crypto.randomUUID();
  const raw: unknown = await chrome.runtime.sendMessage({
    type: 'SCAN_START_REQUESTED',
    requestId,
    payload: { sessionId, sourceTabId: page.tabId, sourceUrl: page.url, configuration },
  } satisfies ExtensionMessage);
  const response = parseExtensionMessage(raw);
  assertResponse(response, requestId, 'SCAN_ACCEPTED');
}

export async function controlScan(
  sessionId: string,
  action: ScanControlRequested['payload']['action'],
): Promise<void> {
  const requestId = crypto.randomUUID();
  const raw: unknown = await chrome.runtime.sendMessage({
    type: 'SCAN_CONTROL_REQUESTED',
    requestId,
    payload: { sessionId, action },
  } satisfies ExtensionMessage);
  const response = parseExtensionMessage(raw);
  assertResponse(response, requestId, 'SCAN_ACCEPTED');
}

export async function startIssueVerification(target: VerificationTarget): Promise<void> {
  const requestId = crypto.randomUUID();
  const raw: unknown = await chrome.runtime.sendMessage({
    type: 'VERIFY_ISSUE_REQUESTED',
    requestId,
    payload: target,
  } satisfies ExtensionMessage);
  const response = parseExtensionMessage(raw);
  assertVerificationResponse(response, requestId);
}

export async function showOverlay(payload: OverlayRenderPayload): Promise<void> {
  const requestId = crypto.randomUUID();
  const raw: unknown = await chrome.runtime.sendMessage({
    type: 'OVERLAY_SHOW_REQUESTED',
    requestId,
    payload,
  } satisfies ExtensionMessage);
  const response = parseExtensionMessage(raw);
  assertOverlayResponse(response, requestId, 'OVERLAY_RENDERED');
}

export async function closeOverlay(sessionId: string): Promise<void> {
  const requestId = crypto.randomUUID();
  const raw: unknown = await chrome.runtime.sendMessage({
    type: 'OVERLAY_CLOSE_REQUESTED',
    requestId,
    payload: { sessionId },
  } satisfies ExtensionMessage);
  const response = parseExtensionMessage(raw);
  assertOverlayResponse(response, requestId, 'OVERLAY_CLOSED');
}

export function subscribeToScanMessages(listener: (message: ExtensionMessage) => void): () => void {
  const handler = (raw: unknown) => {
    try {
      const message = parseExtensionMessage(raw);
      if (
        message.type === 'SCAN_PROGRESS_UPDATED' ||
        message.type === 'SCAN_COMPLETED' ||
        message.type === 'SCAN_CANCELLED' ||
        message.type === 'SCAN_FAILED' ||
        message.type === 'VERIFICATION_PROGRESS_UPDATED' ||
        message.type === 'ISSUE_VERIFICATION_COMPLETED' ||
        message.type === 'ISSUE_VERIFICATION_FAILED'
      ) {
        listener(message);
      }
    } catch {
      // Other extension messages are ignored by this focused subscription.
    }
  };
  chrome.runtime.onMessage.addListener(handler);
  return () => chrome.runtime.onMessage.removeListener(handler);
}

function assertVerificationResponse(response: ExtensionMessage, requestId: string): void {
  if (!('requestId' in response) || response.requestId !== requestId) {
    throw new Error('Response did not match the verification request.');
  }
  if (response.type === 'PROTOCOL_ERROR') throw new Error(response.payload.message);
  if (response.type !== 'VERIFY_ISSUE_ACCEPTED') {
    throw new Error('Unexpected verification response.');
  }
}

function assertResponse(
  response: ExtensionMessage,
  requestId: string,
  expectedType: 'SCAN_ACCEPTED',
): void {
  if (!('requestId' in response) || response.requestId !== requestId) {
    throw new Error('Response did not match the scan request.');
  }
  if (response.type === 'PROTOCOL_ERROR') throw new Error(response.payload.message);
  if (response.type !== expectedType) throw new Error('Unexpected scan response.');
}

function assertOverlayResponse(
  response: ExtensionMessage,
  requestId: string,
  expectedType: 'OVERLAY_RENDERED' | 'OVERLAY_CLOSED',
): void {
  if (!('requestId' in response) || response.requestId !== requestId) {
    throw new Error('Response did not match the overlay request.');
  }
  if (response.type === 'PROTOCOL_ERROR') throw new Error(response.payload.message);
  if (response.type !== expectedType) throw new Error('Unexpected overlay response.');
}

function originPattern(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Only normal HTTP and HTTPS pages can be scanned.');
  }
  return `${url.origin}/*`;
}
