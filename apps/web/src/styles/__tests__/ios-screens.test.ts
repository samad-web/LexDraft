// ios-screens.css: the iPhone-app (Capacitor iOS) look for the in-page
// screens. Everything must be gated to html.ios-app so the website and the
// Android app stay exactly as they are; these tests stop an ungated rule or
// a sub-44pt tap target from slipping in.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const raw = readFileSync(resolve(__dirname, '../ios-screens.css'), 'utf8').replace(/\r\n/g, '\n');
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');

/** Every top-level selector list (rules inside @media/@supports included). */
function selectors(src: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let buf = '';
  for (const ch of src) {
    if (ch === '{') {
      const sel = buf.trim();
      if (!sel.startsWith('@') && depth >= 0) out.push(sel);
      depth++;
      buf = '';
    } else if (ch === '}') {
      depth--;
      buf = '';
    } else if (ch === ';' ) {
      buf = '';
    } else {
      buf += ch;
    }
  }
  return out;
}

describe('ios-screens.css is gated to the iPhone app', () => {
  const sels = selectors(css);

  it('has rules', () => {
    expect(sels.length).toBeGreaterThan(50);
  });

  it('every selector starts with html.ios-app (or is the .ios-only helper)', () => {
    const ungated = sels
      .flatMap((s) => s.split(',').map((p) => p.trim()))
      .filter((p) => p && !p.startsWith('html.ios-app') && p !== '.ios-only');
    expect(ungated).toEqual([]);
  });

  it('.ios-only is hidden everywhere except the iPhone app', () => {
    expect(css).toMatch(/(^|\n)\.ios-only\s*\{\s*display:\s*none/);
    expect(css).toMatch(/html\.ios-app \.ios-only[^{]*\{[^}]*display:\s*revert/);
    expect(css).toMatch(/html\.ios-app \.ios-hide[^{]*\{[^}]*display:\s*none/);
  });
});

describe('ios-screens.css keeps 44pt tap targets', () => {
  it('does not shrink the small-button height below the 44px touch rule', () => {
    const m = css.match(/--btn-sm-h:\s*(\d+)px/);
    if (m) expect(Number(m[1])).toBeGreaterThanOrEqual(44);
  });

  it('chips, segmented controls and the sort pull-down are 44px boxes', () => {
    for (const sel of [
      'html.ios-app .chip {',
      "html.ios-app[data-ui='chambers'] .section-tabs .pill-nav button {",
      'html.ios-app .cs-sort .select-trigger {',
    ]) {
      const at = css.indexOf(sel);
      expect(at, sel).toBeGreaterThanOrEqual(0);
      const body = css.slice(at, css.indexOf('}', at));
      expect(body, sel).toMatch(/height:\s*44px/);
    }
  });
});

describe('dashboard KPI tiles fit the phone', () => {
  it('lays the KPIs out as a 2-column grid, not a sideways strip', () => {
    const at = css.indexOf("html.ios-app[data-ui='chambers'] .adv-kpis {");
    expect(at).toBeGreaterThanOrEqual(0);
    const body = css.slice(at, css.indexOf('}', at));
    expect(body).toMatch(/display:\s*grid/);
    expect(body).toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    expect(body).toMatch(/margin:\s*0/);
  });

  it('long figures drop to their own row and never overflow the tile', () => {
    expect(css).toMatch(/\.adv-kpi\[data-long\][^{]*\{[^}]*grid-template-areas/);
    expect(css).toMatch(/html\.ios-app \.adv-kpi-value \{[^}]*text-overflow:\s*ellipsis/);
  });
});
