import type {
  ComputedStyleEvidence,
  DetectedIssue,
  ElementSnapshot,
  FailureType,
  LayoutSnapshot,
} from '@layoutradar/shared-types';

export type Detector = (snapshot: LayoutSnapshot) => DetectedIssue[];

export function issueKey(type: FailureType, element: ElementSnapshot): string {
  return `${type}:${element.fingerprint.primarySelector}:${element.fingerprint.ancestrySignature}`.slice(
    0,
    1_500,
  );
}

export function px(value: string | undefined): number | undefined {
  if (value === undefined || !/^-?\d+(?:\.\d+)?px$/.test(value.trim())) return undefined;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function style(
  styles: ComputedStyleEvidence,
  property: keyof ComputedStyleEvidence,
): string {
  return styles[property] ?? '';
}

export function isOverlayLike(element: ElementSnapshot): boolean {
  const role = element.fingerprint.role;
  return (
    style(element.styles, 'position') === 'fixed' ||
    role === 'dialog' ||
    role === 'tooltip' ||
    role === 'alertdialog'
  );
}

export function isLikelyDecorativeOverflow(element: ElementSnapshot): boolean {
  return style(element.styles, 'transform') !== 'none' && element.priority < 80;
}

export function overflowAllowance(styles: ComputedStyleEvidence, axis: 'x' | 'y'): string {
  return style(styles, axis === 'x' ? 'overflow-x' : 'overflow-y') || style(styles, 'overflow');
}

export function compactTextElement(element: ElementSnapshot): boolean {
  return (
    ['button', 'a', 'label', 'summary', 'h1', 'h2', 'h3', 'h4'].includes(
      element.fingerprint.tagName,
    ) || ['button', 'tab', 'link'].includes(element.fingerprint.role ?? '')
  );
}
