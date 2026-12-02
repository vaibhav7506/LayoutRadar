import {
  buildElementFingerprint,
  textSignature,
  type ElementIdentityInput,
} from '@layoutradar/scan-engine';
import type { ElementFingerprint } from '@layoutradar/shared-types';

const COMPACT_TEXT_SELECTOR =
  'button,a,[role="button"],[role="tab"],label,summary,h1,h2,h3,h4,h5,h6';

export function fingerprintElement(element: Element): ElementFingerprint {
  return buildElementFingerprint(identityFor(element));
}

function identityFor(element: Element): ElementIdentityInput {
  const tagName = element.tagName.toLowerCase();
  const id = nonEmpty(element.id);
  const testId = nonEmpty(element.getAttribute('data-testid'));
  const role = nonEmpty(element.getAttribute('role'));
  const accessibleName = accessibleNameFor(element);
  const directText = directTextFor(element);
  return {
    tagName,
    ...(id === undefined ? {} : { id }),
    ...(testId === undefined ? {} : { testId }),
    classes: [...element.classList],
    ...(role === undefined ? {} : { role }),
    ...(accessibleName === undefined ? {} : { accessibleName }),
    ...(textSignature(directText ?? accessibleName ?? '') === undefined
      ? {}
      : { textSignature: textSignature(directText ?? accessibleName ?? '') }),
    ancestrySignature: ancestryFor(element),
    siblingIndex: siblingIndexFor(element),
  };
}

function accessibleNameFor(element: Element): string | undefined {
  const labelled = nonEmpty(element.getAttribute('aria-label'));
  if (labelled !== undefined) return normalize(labelled).slice(0, 80);
  if (!element.matches(COMPACT_TEXT_SELECTOR)) return undefined;
  return directTextFor(element)?.slice(0, 80);
}

function directTextFor(element: Element): string | undefined {
  let value = '';
  for (const node of element.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) value += ` ${node.textContent?.slice(0, 100) ?? ''}`;
    if (value.length >= 200) break;
  }
  return nonEmpty(normalize(value).slice(0, 200));
}

function ancestryFor(element: Element): string {
  const parts: string[] = [];
  let current = element.parentElement;
  while (current !== null && parts.length < 4) {
    const tag = current.tagName.toLowerCase();
    const id = nonEmpty(current.id);
    const stableClass = [...current.classList].find(
      (name) => name.length < 60 && !/^css-/.test(name),
    );
    parts.unshift(
      id !== undefined
        ? `${tag}#${safeSegment(id)}`
        : `${tag}${stableClass === undefined ? '' : `.${safeSegment(stableClass)}`}`,
    );
    current = current.parentElement;
  }
  return parts.join('>') || 'html';
}

function siblingIndexFor(element: Element): number {
  let index = 0;
  let sibling = element.previousElementSibling;
  while (sibling !== null) {
    if (sibling.tagName === element.tagName) index += 1;
    sibling = sibling.previousElementSibling;
  }
  return index;
}

function safeSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80);
}

function normalize(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function nonEmpty(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === '' ? undefined : trimmed;
}
