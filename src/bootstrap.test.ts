import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'fs';

const html = readFileSync(
  new URL('../index.html', import.meta.url).pathname,
  'utf8'
);

describe('bootstrap html', () => {
  it('has one mount point, accessible lang, mobile viewport, and noscript guidance', () => {
    const dom = new JSDOM(html);
    const document = dom.window.document;

    const roots = document.querySelectorAll('#root');
    expect(roots.length).toBe(1);

    expect(document.documentElement.lang).toBe('en');

    const viewport = document.querySelector('meta[name="viewport"]');
    expect(viewport).not.toBeNull();
    expect(viewport?.getAttribute('content')).toContain('width=device-width');

    const noscript = document.querySelector('noscript');
    expect(noscript).not.toBeNull();
    expect(noscript?.textContent).toContain('JavaScript');

    expect(document.title).toBe('CutIDE');
  });
});
