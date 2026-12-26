// =============================================================================
// LandingArt - the landing hero's 3D animation: to the right of the headline on
// wide screens, in a gap under the headline on phones and tablets.
//
// "Frozen second": a clock bursts apart, time stops with a finished draft at
// its centre, then it all rewinds (lib/frozen-second.ts, three.js). This file
// decides when it runs and where it sits:
//   - loaded only after the page itself has loaded, in its own chunk, so the
//     headline and buttons never wait for it;
//   - never with data saver on; on narrow screens with smaller textures, and a
//     phone too weak to move it gets the still picture;
//   - measured against the headline, so it never sits under the words;
//   - stops while it is off screen; draws one still picture under reduced
//     motion; without WebGL there is no picture and the narrow gap closes.
// =============================================================================

import { useEffect, useRef } from 'react';
import type { FrozenSecond, StageLayout } from '@/lib/frozen-second';
import { FROZEN_AT } from '@/lib/frozen-second-timeline';
import { useReducedMotion } from '@/hooks/useReducedMotion';

const WIDE = '(min-width: 901px)';
/** On the hero when there is no picture: closes the gap under the headline (globals.css). */
const NO_ART = 'lx-no-art';
const isDark = () => document.documentElement.dataset.theme === 'dark';

export function LandingArt() {
  const host = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();

  useEffect(() => {
    const box = host.current;
    const hero = box?.parentElement;
    if (!box || !hero || !window.matchMedia) return;
    const wide = window.matchMedia(WIDE);
    const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saveData) {
      hero.classList.add(NO_ART);
      return () => hero.classList.remove(NO_ART);
    }

    let gone = false, loading = false, visible = true, raf = 0, idle = 0;
    let stage: FrozenSecond | null = null;
    let place: (StageLayout & { left: number; top: number }) | null = null;
    // At least 1.5 so the shards' edges are smooth on ordinary screens too; the
    // narrow canvas is small, so it can afford a phone's sharper screen.
    let ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1.5), wide.matches ? 2 : 2.5);
    /** Show the still picture: reduced motion, or a phone that cannot keep up. */
    let rest = still;
    let start = 0, last = 0, slow = 0, px = 0, py = 0;
    /** When the scene was put on hold for a theme switch, 0 while it runs. */
    let held = 0;
    const seconds = () => (start ? ((held || performance.now()) - start) / 1000 : 0);
    const cleanups: (() => void)[] = [];

    /** From mid-page to the window's right edge; the clock centred in the room beside the headline. */
    const beside = (h: DOMRect, page: number) => {
      const left = page * 0.5, up = Math.min(90, h.top + window.scrollY), height = h.height + up + 90;
      const words = document.createRange();
      words.selectNodeContents(hero.querySelector('h1') ?? hero);
      const from = Math.max(words.getBoundingClientRect().right + 20, page * 0.55), room = page - from - 10;
      return {
        left: left - h.left, top: -up, width: page - left, height,
        cx: from + room / 2 - left, cy: up + h.height / 2, radius: Math.max(90, Math.min(room / 2, (h.height + 120) * 0.44)),
      };
    };
    /** Page wide, centred in the gap the stylesheet leaves under the headline. */
    const below = (h: DOMRect, page: number) => {
      const title = hero.querySelector('h1');
      const gap = title ? parseFloat(getComputedStyle(title).marginBottom) : 0, bleed = 40;
      // offsetTop, not the rect: the headline may still be sliding in.
      return {
        left: -h.left, top: (title ? title.offsetTop + title.offsetHeight : 0) - bleed, width: page, height: gap + bleed * 2,
        cx: page / 2, cy: bleed + gap / 2, radius: Math.min(gap * 0.46, page * 0.4), draft: 1.4,
      };
    };
    const layout = () => {
      if (!stage) return;
      place = (wide.matches ? beside : below)(hero.getBoundingClientRect(), document.documentElement.clientWidth);
      Object.assign(box.style, { left: `${place.left}px`, top: `${place.top}px`, width: `${place.width}px`, height: `${place.height}px` });
      stage.layout(place, ratio);
      if (rest) stage.render(FROZEN_AT);
      else if (held) stage.render(seconds(), px, py);
    };

    const frame = (now: number) => {
      raf = 0;
      if (!stage || !visible) return;
      start ||= now;
      // The page-turn between themes needs the whole graphics chip: hold the
      // scene still under it (lib/theme-transition.ts sets the class).
      if (document.documentElement.classList.contains('theme-vt')) {
        held ||= now;
        raf = requestAnimationFrame(frame);
        return;
      }
      if (held) { start += now - held; held = last = 0; }
      // Weak graphics: draw fewer pixels rather than fewer frames.
      if (last && now - last < 250) {
        slow = slow * 0.95 + (now - last) * 0.05;
        // Phones in battery saver run at 30 frames a second by choice: not weak.
        if (slow > (wide.matches ? 26 : 40) && now - start > 2500) {
          if (ratio > 1) { ratio = Math.max(1, ratio - 0.5); slow = 0; stage.layout(place!, ratio); }
          else if (!wide.matches) { rest = true; stage.render(FROZEN_AT); return; }
        }
      }
      last = now;
      stage.render((now - start) / 1000, px, py);
      raf = requestAnimationFrame(frame);
    };
    const play = () => {
      if (!stage || rest || raf || !visible) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    };

    const load = async () => {
      if (loading) return;
      loading = true;
      try {
        const [{ createFrozenSecond }] = await Promise.all([
          import('@/lib/frozen-second'),
          // The dial is painted with the page's serif; do not wait for ever.
          Promise.race([document.fonts?.load('600 40px "Source Serif 4"'), new Promise((r) => setTimeout(r, 2500))]).catch(() => undefined),
        ]);
        if (gone) return;
        const canvas = document.createElement('canvas');
        stage = createFrozenSecond(canvas, !wide.matches);
        box.append(canvas);
        cleanups.push(() => canvas.remove());
      } catch {
        if (!gone) hero.classList.add(NO_ART); // no WebGL, or the chunk did not arrive
        return;
      }
      stage.setTheme(isDark());
      layout();

      const sized = new ResizeObserver(layout);
      sized.observe(hero);
      sized.observe(document.documentElement);
      const seen = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; play(); });
      seen.observe(box);
      // Repaint inside the same task, so the theme switch's snapshot is right.
      let dark = isDark();
      const themed = new MutationObserver(() => {
        if (dark === isDark()) return;
        dark = isDark();
        stage?.setTheme(dark);
        stage?.render(rest ? FROZEN_AT : seconds(), px, py);
      });
      themed.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      const point = (e: PointerEvent) => {
        if (!place || e.pointerType === 'touch') return;
        const b = box.getBoundingClientRect();
        px = (e.clientX - b.left - place.cx) / place.radius;
        py = -(e.clientY - b.top - place.cy) / place.radius;
      };
      if (!still) window.addEventListener('pointermove', point, { passive: true });
      cleanups.push(() => { sized.disconnect(); seen.disconnect(); themed.disconnect(); window.removeEventListener('pointermove', point); });
      box.classList.add('on');
      play();
    };

    const soon = () => { idle = window.setTimeout(() => void load(), 300); };
    if (document.readyState === 'complete') soon();
    else window.addEventListener('load', soon, { once: true });

    return () => {
      gone = true;
      window.removeEventListener('load', soon);
      clearTimeout(idle);
      cancelAnimationFrame(raf);
      box.classList.remove('on');
      hero.classList.remove(NO_ART);
      stage?.dispose();
      cleanups.forEach((f) => f());
    };
  }, [still]);

  return <div className="lx-art" ref={host} aria-hidden />;
}
