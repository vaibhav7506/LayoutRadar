import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const source = resolve(root, 'apps/extension/dist');
const output = resolve(root, 'release-preview');
await mkdir(output, { recursive: true });
await cp(source, output, { recursive: true });
const htmlPath = resolve(output, 'sidepanel.html');
const html = await readFile(htmlPath, 'utf8');
await writeFile(htmlPath, html.replace('<head>', `<head><script>${mockChrome()}</script>`));
console.log('Created release-preview/sidepanel.html.');

function mockChrome() {
  return String.raw`
    (() => {
      const listeners = new Set();
      const storage = {};
      const page = { tabId: 7, title: 'LayoutRadar fixture', url: 'http://127.0.0.1:4173/fixtures/core-detectors.html?fixture=fixed', origin: 'http://127.0.0.1:4173', availability: 'ready' };
      const sendMessage = async (message) => {
        if (message.type === 'GET_ACTIVE_PAGE_REQUESTED') return { type: 'ACTIVE_PAGE_RESPONDED', requestId: message.requestId, payload: page };
        if (message.type === 'PING_ACTIVE_PAGE_REQUESTED') return { type: 'PING_RESPONDED', requestId: message.requestId, payload: { title: page.title, url: page.url, viewportWidth: 639, viewportHeight: 900 } };
        if (message.type === 'SCAN_START_REQUESTED') {
          setTimeout(() => listeners.forEach((listener) => listener(completed(message.payload.sessionId))), 80);
          return { type: 'SCAN_ACCEPTED', requestId: message.requestId, payload: { sessionId: message.payload.sessionId, status: 'preparing' } };
        }
        if (message.type === 'SCAN_CONTROL_REQUESTED') return { type: 'SCAN_ACCEPTED', requestId: message.requestId, payload: { sessionId: message.payload.sessionId, status: 'cancelled' } };
        if (message.type === 'VERIFY_ISSUE_REQUESTED') {
          setTimeout(() => listeners.forEach((listener) => listener({ type: 'ISSUE_VERIFICATION_COMPLETED', payload: { verificationId: message.payload.verificationId, scanSessionId: message.payload.scanSessionId, groupKey: message.payload.groupKey, status: 'fixed', verificationMinimumWidth: 623, verificationMaximumWidth: 716, testedWidthCount: 14, beforeRanges: message.payload.originalRanges, afterRanges: [], beforeAmount: message.payload.originalAmount, completedAt: new Date().toISOString(), evidence: ['Failure span: 62 px before -> none after', 'Tested 14 widths with 1 px boundary narrowing.'] } })), 120);
          return { type: 'VERIFY_ISSUE_ACCEPTED', requestId: message.requestId, payload: { verificationId: message.payload.verificationId, groupKey: message.payload.groupKey } };
        }
        if (message.type === 'OVERLAY_SHOW_REQUESTED') return { type: 'OVERLAY_RENDERED', requestId: message.requestId, payload: { sessionId: message.payload.sessionId, viewportWidth: message.payload.targetWidth, viewportHeight: message.payload.viewportHeight } };
        if (message.type === 'OVERLAY_CLOSE_REQUESTED') return { type: 'OVERLAY_CLOSED', requestId: message.requestId, payload: { sessionId: message.payload.sessionId } };
      };
      globalThis.chrome = {
        runtime: { sendMessage, onMessage: { addListener: (listener) => listeners.add(listener), removeListener: (listener) => listeners.delete(listener) } },
        storage: { local: { get: async (key) => typeof key === 'string' ? { [key]: storage[key] } : storage, set: async (values) => Object.assign(storage, values), remove: async (key) => delete storage[key] } },
        permissions: { request: async () => true }
      };
      function completed(sessionId) {
        return { type: 'SCAN_COMPLETED', payload: { sessionId, status: 'completed', testedWidths: [638, 639], totalWidths: 2, percentage: 100, elapsedMs: 920, measurements: [], suspectedIssueCount: 1, latestIssues: [], stage: 'complete', unresolvedBoundaryCount: 0, results: {
          minimumWidth: 620, maximumWidth: 720, testedWidthCount: 2, coarseWidthCount: 2, adaptiveWidthCount: 0, totalIssueGroupCount: 1, resultsTruncated: false,
          widthMap: [{ startWidth: 620, endWidth: 638, state: 'passing', issueGroupKeys: [] }, { startWidth: 639, endWidth: 700, state: 'failing', issueGroupKeys: ['fixed:#target'] }, { startWidth: 701, endWidth: 720, state: 'passing', issueGroupKeys: [] }],
          issueGroups: [{
            groupKey: 'fixed:#target', occurrenceCount: 1, testedFailureWidths: [639],
            representative: { issueKey: 'fixed:#target', type: 'fixed-width-constraint', width: 639, severity: 'critical', confidence: 'high', title: 'Fixed width exceeds its parent', amount: 80,
              element: { primarySelector: '#target', fallbackSelectors: ['.target'], tagName: 'div', id: 'target', classes: ['target'], ancestrySignature: 'body>main' },
              evidence: [{ label: 'Required width', value: '700 px' }], likelyCause: { title: 'Fixed constraint', explanation: 'The element is wider than its parent.', suggestedInvestigation: 'Inspect width and min-width.', properties: ['width'] } },
            ranges: [{ startWidth: 639, endWidth: 700, firstFailingWidth: 639, lastWorkingWidth: 638 }],
            diagnosis: { completeness: 'complete', message: 'Authored width evidence is available.' },
            rootCauseCandidates: [{ type: 'authored-constraint', title: 'Authored width constraint', explanation: 'The 700 px width exceeds 620 px available space.', score: 96, confidence: 'high', evidence: [{ kind: 'geometry', label: 'Width difference', value: '700 px required - 620 px available' }], properties: [{ property: 'width', computedValue: '700px', owner: 'element' }], suggestedInvestigation: 'Inspect width and min-width near 639 px.' }]
          }]
        } } };
      }
    })();
  `;
}
