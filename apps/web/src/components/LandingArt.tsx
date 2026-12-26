// =============================================================================
// LandingArt - the landing hero's animation: to the right of the headline on
// wide screens, under it on phones and tablets.
//
// "Frozen second": a clock bursts apart, time stops with a finished draft at
// its centre, then it all rewinds. It is a recorded clip of a 3D scene
// (lib/frozen-second.ts, recorded by scripts/render-hero-clip.mjs), so nothing
// is built on the visitor's device:
//   - a picture of the clip's first frame shows with the page (globals.css
//     .lx-art); the clip starts loading right after it and takes over;
//   - reduced motion, data saver, or a browser that will not play it: the
//     still picture of the frozen moment;
//   - paused while off screen and during the light/dark page-turn.
// =============================================================================

import { useEffect, useRef } from 'react';
import phoneDark from '@/assets/hero/hero-clock-phone-dark.mp4';
import phoneLight from '@/assets/hero/hero-clock-phone-light.mp4';
import wideDark from '@/assets/hero/hero-clock-wide-dark.mp4';
import wideLight from '@/assets/hero/hero-clock-wide-light.mp4';
import { useReducedMotion } from '@/hooks/useReducedMotion';

/** Same width as the .lx-art rules in globals.css. */
const WIDE = '(min-width: 901px)';

export function LandingArt() {
  const host = useRef<HTMLDivElement>(null);
  const clip = useRef<HTMLVideoElement>(null);
  const still = useReducedMotion();

  // Wide screens: centre the clock in the room beside the measured headline.
  useEffect(() => {
    const box = host.current;
    const hero = box?.closest<HTMLElement>('.lx-hero');
    const title = hero?.querySelector('h1');
    if (!box || !hero || !title) return;
    const place = () => {
      const h = hero.getBoundingClientRect(), page = document.documentElement.clientWidth;
      const words = document.createRange();
      words.selectNodeContents(title);
      const from = Math.max((words.getBoundingClientRect?.().right ?? 0) + 20, page * 0.55), room = page - from - 10;
      box.style.setProperty('--x', `${from + room / 2 - h.left}px`);
      box.style.setProperty('--y', `${h.height / 2}px`);
      box.style.setProperty('--r', `${Math.max(90, Math.min(room / 2, (h.height + 120) * 0.44))}px`);
      box.classList.add('placed');
    };
    place();
    void document.fonts?.ready.then(place);
    if (typeof ResizeObserver === 'undefined') return;
    const sized = new ResizeObserver(place);
    sized.observe(hero);
    sized.observe(document.documentElement);
    return () => sized.disconnect();
  }, []);

  useEffect(() => {
    const box = host.current, video = clip.current;
    if (!box || !video || !window.matchMedia || typeof IntersectionObserver === 'undefined') return;
    const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (still || saveData) {
      box.classList.add('rest');
      return () => box.classList.remove('rest');
    }

    const root = document.documentElement, wide = window.matchMedia(WIDE);
    let ready = false, visible = false, src = '';
    const update = () => {
      if (!ready) return;
      const dark = root.dataset.theme === 'dark';
      const next = wide.matches ? (dark ? wideDark : wideLight) : (dark ? phoneDark : phoneLight);
      if (next !== src) {
        // The picture behind it is already the new one; start again from there.
        box.classList.remove('on');
        video.pause();
      }
      // The page-turn between themes needs the whole graphics chip.
      if (!visible || root.classList.contains('theme-vt')) { video.pause(); return; }
      if (next !== src) video.src = src = next;
      video.play().then(() => box.classList.remove('rest'), (e: unknown) => {
        // Battery saver on iPhones: no autoplay. Our own pause() is not a refusal.
        if ((e as DOMException)?.name !== 'AbortError') box.classList.add('rest');
      });
    };
    const playing = () => box.classList.add('on');
    video.addEventListener('playing', playing);
    const seen = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; update(); });
    seen.observe(box);
    const themed = new MutationObserver(update);
    themed.observe(root, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    wide.addEventListener('change', update);
    // Just after the first paint. Not the window's load event: the analytics
    // tags hold that back for seconds on a phone.
    const begin = window.setTimeout(() => { ready = true; update(); }, 150);

    return () => {
      clearTimeout(begin);
      wide.removeEventListener('change', update);
      video.removeEventListener('playing', playing);
      seen.disconnect();
      themed.disconnect();
      video.pause();
      video.removeAttribute('src');
      video.load();
      box.classList.remove('on', 'rest');
    };
  }, [still]);

  return (
    <div className="lx-art" ref={host} aria-hidden>
      <div className="lx-clip">
        <video ref={clip} muted loop playsInline preload="none" tabIndex={-1} disablePictureInPicture />
      </div>
    </div>
  );
}
