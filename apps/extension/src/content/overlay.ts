import type { ElementGeometry, OverlayRenderPayload } from '@layoutradar/shared-types';

const HOST_ID = '__layoutradar-overlay-host';
let expiryTimer: number | undefined;
let lifecyclePort: chrome.runtime.Port | undefined;

export function renderOverlay(payload: OverlayRenderPayload): void {
  removeOverlay();
  if (!payload.visible) return;

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText =
    'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;contain:strict;';
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = overlayStyles;
  const layer = document.createElement('div');
  layer.className = `layer mode-${payload.mode}`;

  const liveElement = payload.locked ? undefined : findElement(payload);
  const failingGeometry = liveElement?.getBoundingClientRect();
  const failing = geometryFrom(failingGeometry) ?? payload.comparison.elementAfter.geometry;
  const working = payload.comparison.elementBefore.geometry;
  const parent = liveElement?.parentElement?.getBoundingClientRect();
  const parentGeometry = geometryFrom(parent) ?? payload.comparison.parentAfter?.geometry;
  const palette = contrastPalette(liveElement);
  host.style.setProperty('--lr-label-bg', palette.background);
  host.style.setProperty('--lr-label-text', palette.text);

  if (payload.mode === 'side-by-side') {
    layer.append(
      comparisonFrame('Last working', payload.comparison.workingWidth, working, 'working'),
      comparisonFrame('First failing', payload.comparison.failingWidth, failing, 'failing'),
    );
  } else {
    const viewportEdge = document.createElement('div');
    viewportEdge.className = 'viewport-edge';
    const edgeLabel = document.createElement('span');
    edgeLabel.textContent = `Viewport edge · ${payload.targetWidth}px`;
    viewportEdge.append(edgeLabel);
    layer.append(
      viewportEdge,
      outline('working', working, `Working · ${payload.comparison.workingWidth}px`),
      outline('failing', failing, `${payload.title} · ${payload.targetWidth}px`),
    );
    if (parentGeometry !== undefined) {
      layer.append(outline('parent', parentGeometry, 'Parent content boundary'));
    }
    const overflow = calculateOverflowRegion(failing, parentGeometry, payload.targetWidth);
    if (overflow !== undefined) layer.append(region('overflow', overflow, 'Overflow region'));
    if (payload.collisionRegion !== undefined) {
      layer.append(region('collision', payload.collisionRegion, 'Collision region'));
    }
  }

  const status = document.createElement('div');
  status.className = 'status-label';
  status.textContent = `${payload.mode.replace('-', ' ')} · ${payload.locked ? 'geometry locked' : 'following live element'} · ${payload.selector}`;
  layer.append(status);
  shadow.append(style, layer);
  document.documentElement.append(host);

  try {
    const connectedPort = chrome.runtime.connect({ name: 'layoutradar-overlay-lifecycle' });
    lifecyclePort = connectedPort;
    connectedPort.onDisconnect.addListener(() => {
      if (lifecyclePort !== connectedPort) return;
      lifecyclePort = undefined;
      removeOverlay();
    });
  } catch {
    // The safety expiry still removes the overlay if the extension context is invalidating.
  }

  expiryTimer = window.setTimeout(removeOverlay, 10 * 60 * 1_000);
  window.addEventListener('pagehide', removeOverlay, { once: true });
}

export function removeOverlay(): void {
  window.removeEventListener('pagehide', removeOverlay);
  document.getElementById(HOST_ID)?.remove();
  if (expiryTimer !== undefined) window.clearTimeout(expiryTimer);
  expiryTimer = undefined;
  const port = lifecyclePort;
  lifecyclePort = undefined;
  port?.disconnect();
}

function findElement(payload: OverlayRenderPayload): HTMLElement | undefined {
  const selectors = [
    payload.selector,
    ...payload.comparison.elementAfter.fingerprint.fallbackSelectors,
  ];
  for (const selector of selectors) {
    try {
      const element = document.querySelector(selector);
      if (element instanceof HTMLElement) return element;
    } catch {
      // A fallback selector may no longer be valid after a framework rerender.
    }
  }
  return undefined;
}

function outline(kind: string, geometry: ElementGeometry, label: string): HTMLElement {
  const box = document.createElement('div');
  box.className = `outline ${kind}`;
  position(box, geometry);
  const badge = document.createElement('span');
  badge.textContent = `${label} · ${round(geometry.width)}×${round(geometry.height)}`;
  box.append(badge);
  return box;
}

function region(kind: string, geometry: ElementGeometry, label: string): HTMLElement {
  const box = document.createElement('div');
  box.className = `region ${kind}`;
  box.setAttribute('aria-label', label);
  position(box, geometry);
  return box;
}

function comparisonFrame(
  label: string,
  viewportWidth: number,
  geometry: ElementGeometry,
  kind: string,
): HTMLElement {
  const frame = document.createElement('div');
  frame.className = `comparison-frame ${kind}`;
  const heading = document.createElement('strong');
  heading.textContent = `${label} · ${viewportWidth}px`;
  const canvas = document.createElement('div');
  canvas.className = 'mini-canvas';
  const scale = Math.min(1, 140 / Math.max(viewportWidth, geometry.right, 1));
  const box = document.createElement('i');
  box.style.cssText = `left:${geometry.left * scale}px;top:${Math.max(0, geometry.top) * 0.08}px;width:${Math.max(2, geometry.width * scale)}px;height:${Math.max(2, geometry.height * 0.08)}px`;
  canvas.append(box);
  frame.append(heading, canvas);
  return frame;
}

export function calculateOverflowRegion(
  element: ElementGeometry,
  parent: ElementGeometry | undefined,
  viewportWidth: number,
): ElementGeometry | undefined {
  const boundary = Math.min(viewportWidth, parent?.right ?? viewportWidth);
  if (element.right <= boundary + 1) return undefined;
  return {
    x: boundary,
    y: element.top,
    left: boundary,
    top: element.top,
    right: element.right,
    bottom: element.bottom,
    width: element.right - boundary,
    height: element.height,
  };
}

function geometryFrom(rect: DOMRect | undefined): ElementGeometry | undefined {
  if (rect === undefined) return undefined;
  return {
    x: rect.x,
    y: rect.y,
    left: rect.left,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
  };
}

function position(element: HTMLElement, geometry: ElementGeometry): void {
  element.style.cssText = `left:${geometry.left}px;top:${geometry.top}px;width:${geometry.width}px;height:${geometry.height}px`;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function contrastPalette(element: HTMLElement | undefined): {
  background: string;
  text: string;
} {
  let current: HTMLElement | null | undefined = element;
  while (current !== null && current !== undefined) {
    const match = getComputedStyle(current).backgroundColor.match(
      /rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)(?:[, /]+([\d.]+))?\)/,
    );
    if (match !== null && Number(match[4] ?? 1) > 0.05) {
      const red = Number(match[1] ?? 0);
      const green = Number(match[2] ?? 0);
      const blue = Number(match[3] ?? 0);
      const luminance = (red * 299 + green * 587 + blue * 114) / 255_000;
      return luminance < 0.45
        ? { background: '#f7f7f4', text: '#171817' }
        : { background: '#1b1d1c', text: '#ffffff' };
    }
    current = current.parentElement;
  }
  return { background: '#1b1d1c', text: '#ffffff' };
}

const overlayStyles = `
  :host, * { box-sizing: border-box; }
  .layer { position: fixed; inset: 0; pointer-events: none; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; }
  .outline, .region { position: fixed; }
  .outline { border: 2px solid #e45f2b; }
  .outline > span { position: absolute; left: -2px; bottom: calc(100% + 3px); max-width: 300px; overflow: hidden; padding: 4px 6px; border: 1px solid #7777; border-radius: 3px; background: var(--lr-label-bg, #1b1d1c); color: var(--lr-label-text, #fff); font-size: 10px; line-height: 1.2; text-overflow: ellipsis; white-space: nowrap; box-shadow: 0 1px 4px #0008; }
  .outline.working { border-style: dashed; border-color: #2c8772; }
  .outline.parent { border: 1px dotted #5d6f91; }
  .outline.parent > span { background: #30405f; }
  .overflow { border: 1px solid #b8442f; background: repeating-linear-gradient(135deg, #d6533840 0 5px, #d6533818 5px 10px); }
  .collision { border: 1px solid #8b4aae; background: repeating-linear-gradient(45deg, #8b4aae44 0 4px, transparent 4px 8px), repeating-linear-gradient(-45deg, #8b4aae33 0 4px, transparent 4px 8px); }
  .viewport-edge { position: fixed; top: 0; right: 0; bottom: 0; border-right: 2px solid #e45f2b; }
  .viewport-edge span { position: absolute; right: 4px; bottom: 8px; padding: 3px 5px; border-radius: 3px; background: var(--lr-label-bg, #1b1d1c); color: var(--lr-label-text, #fff); font-size: 9px; white-space: nowrap; }
  .status-label { position: fixed; right: 10px; top: 10px; max-width: min(420px, calc(100vw - 20px)); overflow: hidden; padding: 6px 8px; border: 1px solid #ffffff44; border-radius: 4px; background: #1b1d1ee8; color: #fff; font-size: 10px; text-overflow: ellipsis; white-space: nowrap; box-shadow: 0 2px 10px #0006; }
  .mode-flicker .working { animation: lr-working 1.2s steps(1, end) infinite; }
  .mode-flicker .failing { animation: lr-failing 1.2s steps(1, end) infinite; }
  @keyframes lr-working { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
  @keyframes lr-failing { 0%, 49% { opacity: 0; } 50%, 100% { opacity: 1; } }
  .mode-side-by-side { display: grid; grid-template-columns: 160px 160px; gap: 8px; align-content: end; justify-content: end; padding: 12px; }
  .comparison-frame { padding: 8px; border: 1px solid #ffffff55; border-radius: 5px; background: #1b1d1ee8; color: #fff; box-shadow: 0 2px 10px #0006; }
  .comparison-frame strong { display: block; margin-bottom: 6px; font-size: 9px; }
  .mini-canvas { position: relative; height: 72px; overflow: hidden; border: 1px solid #ffffff33; background: #ffffff0d; }
  .mini-canvas i { position: absolute; min-height: 3px; border: 2px solid #e45f2b; }
  .comparison-frame.working .mini-canvas i { border-style: dashed; border-color: #69c4aa; }
  @media (prefers-reduced-motion: reduce) { .mode-flicker .working, .mode-flicker .failing { animation: none; opacity: 1; } }
`;
