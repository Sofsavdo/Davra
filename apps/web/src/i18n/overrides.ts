type Messages = Record<string, unknown>;

/** Sets `a.b.c` in a nested dictionary, but only where the key already exists as a string. */
export function applyOverrides(base: Messages, overrides: Record<string, string>): Messages {
  const result = structuredClone(base);
  for (const [path, value] of Object.entries(overrides)) {
    const parts = path.split('.');
    let node: Messages = result;
    for (const part of parts.slice(0, -1)) {
      const next = node[part];
      if (typeof next !== 'object' || next === null) {
        node = {};
        break;
      }
      node = next as Messages;
    }
    const last = parts[parts.length - 1]!;
    if (typeof node[last] === 'string') node[last] = value;
  }
  return result;
}

/** Admin-edited texts (TZ 9.6). Fail-safe: any problem means the built-in dictionary is used. */
export async function fetchOverrides(locale: string): Promise<Record<string, string>> {
  try {
    const origin = process.env.API_ORIGIN ?? 'http://localhost:4000';
    const res = await fetch(`${origin}/api/v1/i18n/${locale}`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(1500),
    });
    return res.ok ? ((await res.json()) as Record<string, string>) : {};
  } catch {
    return {};
  }
}
