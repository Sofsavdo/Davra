import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import uz from '../../messages/uz.json';

/** Every `.tsx` under src, so a new component is covered without registering it anywhere. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith('.tsx') ? [path] : [];
  });
}

function lookup(root: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>((acc, part) => (acc as Record<string, unknown> | undefined)?.[part], root);
}

describe('translation keys used in components', () => {
  it('every static t("key") exists in the dictionary (a missing key shows the raw path to users)', () => {
    const missing: string[] = [];
    for (const file of sourceFiles(join(__dirname, '..'))) {
      const code = readFileSync(file, 'utf8');
      // `const t = useTranslations('ns')` or `getTranslations({ namespace: 'ns' })`. The same variable name
      // can be declared again in another function of the file, so each use belongs to the nearest
      // declaration above it.
      const declarations = [
        ...code.matchAll(
          /const (\w+) = (?:useTranslations|await getTranslations)\((?:'([^']+)'|\{[^}]*namespace: '([^']+)'[^}]*\})\)/g,
        ),
      ].map((m) => ({ variable: m[1]!, ns: (m[2] ?? m[3])!, at: m.index! }));
      for (const use of code.matchAll(/\b(\w+)\('([A-Za-z0-9_.]+)'/g)) {
        const declaration = declarations
          .filter((d) => d.variable === use[1] && d.at < use.index!)
          .at(-1);
        if (declaration && lookup(uz, `${declaration.ns}.${use[2]}`) === undefined) {
          missing.push(`${file}: ${declaration.ns}.${use[2]}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
