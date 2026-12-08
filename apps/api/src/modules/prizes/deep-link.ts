/** A sponsor's activation link: `https://…{code}…` (Sellzen is just one such template, TZ 6.2). */
export const DEEP_LINK_PATTERN = /^https:\/\/[^\s{}]+\{code\}[^\s{}]*$/;

/** Fills the template with the code; returns null for a missing or unsafe template. */
export function buildActivationUrl(template: string | null, code: string): string | null {
  if (!template || !DEEP_LINK_PATTERN.test(template)) return null;
  return template.replace('{code}', encodeURIComponent(code));
}
