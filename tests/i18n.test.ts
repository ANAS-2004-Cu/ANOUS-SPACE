import { afterEach, describe, expect, it } from 'vitest';
import { count, setLang, tr } from '../src/shared/i18n';
import { PUBLIC_PROJECTS, categoryLabel } from '../src/data/projects';

const item = (n: number) =>
  count(n, ['item', 'items'], ['عنصر واحد', 'عنصران', 'عناصر', 'عنصرًا']);

afterEach(() => setLang('en'));

describe('language switch', () => {
  it('picks text for the active language', () => {
    setLang('en');
    expect(tr('Copy', 'نسخ')).toBe('Copy');
    setLang('ar');
    expect(tr('Copy', 'نسخ')).toBe('نسخ');
  });

  it('uses the right plural forms', () => {
    setLang('en');
    expect([item(1), item(2)]).toEqual(['1 item', '2 items']);
    setLang('ar');
    expect([item(1), item(2), item(5), item(11)]).toEqual([
      'عنصر واحد',
      'عنصران',
      '5 عناصر',
      '11 عنصرًا',
    ]);
  });

  it('re-reads project texts after switching', () => {
    const scratchpad = PUBLIC_PROJECTS.find((p) => p.id === 'scratchpad')!;
    setLang('en');
    expect(scratchpad.title).toBe('Quick Scratchpad & File Maker');
    setLang('ar');
    expect(scratchpad.title).toMatch(/[\u0600-\u06FF]/);
    expect(categoryLabel('Games')).toBe('ألعاب');
  });
});
