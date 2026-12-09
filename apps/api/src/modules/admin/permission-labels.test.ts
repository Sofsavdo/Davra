import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_PERMISSIONS } from './admin.constants';

/** Every permission must have a plain-language label in all three languages, or the role editor shows a raw key. */
describe('permission labels in the role editor', () => {
  for (const lang of ['uz', 'ru', 'en']) {
    it(`${lang} names every permission and its group`, () => {
      const messages = JSON.parse(
        readFileSync(resolve(__dirname, `../../../../web/messages/${lang}.json`), 'utf8'),
      );
      const staff = messages.admin.staff;
      for (const code of ALL_PERMISSIONS) {
        expect(staff.perm[code.replace('.', '_')], code).toBeTruthy();
        expect(staff.groups[code.split('.')[0]!], code).toBeTruthy();
      }
    });
  }
});
