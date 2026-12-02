import type { ElementFingerprint } from '@layoutradar/shared-types';

export interface ElementIdentityInput {
  tagName: string;
  id?: string | undefined;
  testId?: string | undefined;
  classes: string[];
  role?: string | undefined;
  accessibleName?: string | undefined;
  textSignature?: string | undefined;
  ancestrySignature: string;
  siblingIndex: number;
}

export function buildElementFingerprint(input: ElementIdentityInput): ElementFingerprint {
  const tagName = input.tagName.toLowerCase();
  const classes = stableClasses(input.classes);
  const idSelector = input.id === undefined ? undefined : `#${escapeCssIdentifier(input.id)}`;
  const testIdSelector =
    input.testId === undefined ? undefined : `[data-testid="${escapeAttribute(input.testId)}"]`;
  const classSelector =
    classes.length === 0
      ? undefined
      : `${tagName}${classes
          .slice(0, 3)
          .map((name) => `.${escapeCssIdentifier(name)}`)
          .join('')}`;
  const roleSelector =
    input.role === undefined ? undefined : `${tagName}[role="${escapeAttribute(input.role)}"]`;
  const structuralSelector = `${tagName}:nth-of-type(${input.siblingIndex + 1})`;
  const ancestrySelector = `${input.ancestrySignature}>${structuralSelector}`;
  const selectors = uniqueStrings([
    idSelector,
    testIdSelector,
    classSelector,
    roleSelector,
    ancestrySelector,
    structuralSelector,
  ]);

  return {
    primarySelector: selectors[0] ?? tagName,
    fallbackSelectors: selectors.slice(1, 6),
    tagName,
    ...(input.id === undefined ? {} : { id: input.id.slice(0, 200) }),
    classes,
    ...(input.role === undefined ? {} : { role: input.role.slice(0, 100) }),
    ...(input.accessibleName === undefined
      ? {}
      : { accessibleName: input.accessibleName.slice(0, 80) }),
    ...(input.textSignature === undefined
      ? {}
      : { textSignature: input.textSignature.slice(0, 100) }),
    ancestrySignature: input.ancestrySignature.slice(0, 1_000),
  };
}

export function fingerprintSimilarity(left: ElementFingerprint, right: ElementFingerprint): number {
  if (left.id !== undefined && left.id === right.id) return 1;
  let score = left.tagName === right.tagName ? 0.16 : 0;
  if (left.primarySelector === right.primarySelector) score += 0.34;
  if (left.role !== undefined && left.role === right.role) score += 0.12;
  if (left.accessibleName !== undefined && left.accessibleName === right.accessibleName)
    score += 0.12;
  if (left.textSignature !== undefined && left.textSignature === right.textSignature) score += 0.12;
  if (left.ancestrySignature === right.ancestrySignature) score += 0.08;
  const sharedClasses = left.classes.filter((name) => right.classes.includes(name)).length;
  score += Math.min(0.06, sharedClasses * 0.02);
  return Math.min(1, Math.round(score * 100) / 100);
}

export function textSignature(text: string): string | undefined {
  const normalized = text.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (normalized === '') return undefined;
  let hash = 2_166_136_261;
  for (const character of normalized) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16_777_619);
  }
  return `t${normalized.length}-${(hash >>> 0).toString(36)}`;
}

export function escapeCssIdentifier(value: string): string {
  return [...value]
    .map((character, index) => {
      const safe = /[a-zA-Z0-9_-]/.test(character) && !(index === 0 && /[0-9]/.test(character));
      return safe ? character : `\\${character.codePointAt(0)?.toString(16)} `;
    })
    .join('');
}

function stableClasses(classes: string[]): string[] {
  return uniqueStrings(
    classes.filter(
      (name) =>
        name.length <= 100 && !/^css-[a-z0-9]{6,}$/i.test(name) && !/^[a-f0-9]{8,}$/i.test(name),
    ),
  ).slice(0, 12);
}

function escapeAttribute(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
}

function uniqueStrings(values: Array<string | undefined>): string[] {
  return [...new Set(values.filter((value): value is string => value !== undefined))];
}
