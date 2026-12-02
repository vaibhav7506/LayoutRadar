import type {
  AuthoredDeclaration,
  AuthoredStyleRule,
  RelevantStyleProperty,
  StyleSourceDiscovery,
} from '@layoutradar/shared-types';

import { RELEVANT_STYLE_PROPERTIES } from './styles';

const MAX_INSPECTED_RULES = 3_000;
const MAX_TOTAL_ASSOCIATIONS = 100;
const relevantProperties = new Set<string>(RELEVANT_STYLE_PROPERTIES);

export function collectAuthoredStyleEvidence(
  elements: readonly HTMLElement[],
  maxRulesPerElement: number,
): {
  rulesByElement: Map<HTMLElement, AuthoredStyleRule[]>;
  discovery: StyleSourceDiscovery;
} {
  const rulesByElement = new Map<HTMLElement, AuthoredStyleRule[]>(
    elements.map((element) => [element, []]),
  );
  const computedStyles = new Map(elements.map((element) => [element, getComputedStyle(element)]));
  let inspectedRuleCount = 0;
  let inaccessibleStylesheetCount = 0;
  let associationCount = 0;
  let limitReached = false;

  elements.forEach((element) => {
    const declarations = declarationsFor(element.style, computedStyles.get(element));
    if (declarations.length > 0) {
      rulesByElement.get(element)?.push({
        stylesheetName: 'style attribute',
        selector: elementSelectorLabel(element),
        declarations,
      });
      associationCount += 1;
    }
  });

  [...document.styleSheets].forEach((stylesheet, index) => {
    if (limitReached || isLayoutRadarSheet(stylesheet)) return;
    let rules: CSSRuleList;
    try {
      rules = stylesheet.cssRules;
    } catch {
      inaccessibleStylesheetCount += 1;
      return;
    }
    visitRules(rules, stylesheetLabel(stylesheet, index), []);
  });

  const status: StyleSourceDiscovery['status'] =
    inspectedRuleCount === 0 && inaccessibleStylesheetCount > 0
      ? 'unavailable'
      : inaccessibleStylesheetCount > 0 || limitReached
        ? 'partial'
        : 'complete';
  return {
    rulesByElement,
    discovery: { status, inspectedRuleCount, inaccessibleStylesheetCount, limitReached },
  };

  function visitRules(rules: CSSRuleList, stylesheetName: string, mediaQueries: string[]): void {
    for (const rule of [...rules]) {
      if (inspectedRuleCount >= MAX_INSPECTED_RULES || associationCount >= MAX_TOTAL_ASSOCIATIONS) {
        limitReached = true;
        return;
      }
      if (rule instanceof CSSMediaRule) {
        if (matchMedia(rule.conditionText).matches) {
          visitRules(rule.cssRules, stylesheetName, [...mediaQueries, rule.conditionText]);
        }
        continue;
      }
      if (rule instanceof CSSStyleRule) {
        inspectedRuleCount += 1;
        associateRule(rule, stylesheetName, mediaQueries);
        continue;
      }
      if ('cssRules' in rule && rule.cssRules instanceof CSSRuleList) {
        visitRules(rule.cssRules, stylesheetName, mediaQueries);
      }
    }
  }

  function associateRule(rule: CSSStyleRule, stylesheetName: string, mediaQueries: string[]): void {
    for (const element of elements) {
      const matches = safeMatches(element, rule.selectorText);
      const current = rulesByElement.get(element);
      if (!matches || current === undefined || current.length >= maxRulesPerElement) continue;
      const declarations = declarationsFor(rule.style, computedStyles.get(element));
      if (declarations.length === 0) continue;
      current.push({
        stylesheetName,
        selector: rule.selectorText.slice(0, 1_000),
        ...(mediaQueries.length === 0
          ? {}
          : { mediaQuery: mediaQueries.join(' and ').slice(0, 500) }),
        declarations,
      });
      associationCount += 1;
      if (associationCount >= MAX_TOTAL_ASSOCIATIONS) return;
    }
  }
}

function declarationsFor(
  style: CSSStyleDeclaration,
  computed: CSSStyleDeclaration | undefined,
): AuthoredDeclaration[] {
  if (computed === undefined) return [];
  const declarations: AuthoredDeclaration[] = [];
  for (const property of [...style]) {
    if (!relevantProperties.has(property)) continue;
    const value = style.getPropertyValue(property).trim().slice(0, 500);
    if (value === '') continue;
    declarations.push({
      property: property as RelevantStyleProperty,
      value,
      important: style.getPropertyPriority(property) === 'important',
      overridden: normalize(computed.getPropertyValue(property)) !== normalize(value),
    });
    if (declarations.length >= 20) break;
  }
  return declarations;
}

function stylesheetLabel(stylesheet: CSSStyleSheet, index: number): string {
  if (stylesheet.href === null) return `inline stylesheet ${index + 1}`;
  try {
    const url = new URL(stylesheet.href);
    return (url.pathname.split('/').filter(Boolean).at(-1) || url.hostname).slice(0, 300);
  } catch {
    return `linked stylesheet ${index + 1}`;
  }
}

function isLayoutRadarSheet(stylesheet: CSSStyleSheet): boolean {
  return (
    stylesheet.ownerNode instanceof HTMLStyleElement &&
    stylesheet.ownerNode.dataset.layoutradarDiagnostic !== undefined
  );
}

function safeMatches(element: HTMLElement, selector: string): boolean {
  try {
    return element.matches(selector);
  } catch {
    return false;
  }
}

function elementSelectorLabel(element: HTMLElement): string {
  if (element.id !== '') return `#${element.id}`.slice(0, 1_000);
  return element.tagName.toLowerCase();
}

function normalize(value: string): string {
  return value.replaceAll(/\s+/g, ' ').trim().toLowerCase();
}
