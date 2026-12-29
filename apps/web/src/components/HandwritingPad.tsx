// handwritten-notes (owner 2026-12-29): write by hand with the Apple Pencil, a
// stylus or a finger on an iPad or phone, or add photos of paper notes, then
// "Read my writing" turns them into text the advocate checks before it goes
// into the Draft box or a case note (AI drafting reads case notes).
// Offline (Court Mode), the pages can be kept on the phone as pictures and are
// filed in the case when the signal is back.
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon } from '@lexdraft/ui';
import { Modal } from './Modal';
import { useNet } from '@/lib/connectivity';
import { useAuthStore } from '@/store/auth';
import { useConfirmOrNative } from './ConfirmDialog';
import {
  blankPage, exportPage, pagesToRead, readHandwriting, unclearNote,
  type PadPage, type PadStroke,
} from '@/lib/handwriting';
import { addPoint, hasStylusTouch, shouldDraw, toPagePoint } from '@/lib/review-ink';

const ASPECT = 1.3; // page height / width (close to A4 portrait, fits an iPad screen)
const INK = { black: '#121212', blue: '#1a4dd9' } as const;
type Ink = keyof typeof INK;
const PEN_W = 0.004; // stroke width relative to page width
export const MAX_PAGES = 6; // the reader takes up to 6 pages at a time

function drawPage(ctx: CanvasRenderingContext2D, page: PadPage, w: number, h: number): void {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  // Faint ruled lines help writing stay straight; they are not exported.
  ctx.strokeStyle = 'rgba(0,0,0,0.06)';
  ctx.lineWidth = 1;
  for (let y = h / 20; y < h; y += h / 20) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  for (const s of page.strokes) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK[s.color as Ink] ?? INK.black;
    ctx.lineWidth = Math.max(1.2, s.w * w);
    ctx.beginPath();
    s.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h)));
    if (s.pts.length === 1) ctx.lineTo(s.pts[0]![0] * w + 0.5, s.pts[0]![1] * h);
    ctx.stroke();
    ctx.restore();
  }
}

export interface HandwritingPadProps {
  open: boolean;
  onClose: () => void;
  /** The checked text, after "Read my writing". Omit to offer only saving. */
  onText?: (text: string) => void;
  /** Keep the pages as pictures (Court Mode: works offline). */
  onSavePictures?: (pictures: Blob[]) => Promise<void>;
  /** Case title / parties: helps the reader with names (never copied in). */
  hint?: string;
  title?: string;
  useLabel?: string;
  /** my-notes: the words on the save button and its tooltip. */
  saveLabel?: string;
  saveTitle?: string;
}

export function HandwritingPad({ open, onClose, onText, onSavePictures, hint, title = 'Write by hand', useLabel = 'Use this text', saveLabel = 'Save as picture', saveTitle = 'Kept on this phone and filed in the case when there is signal' }: HandwritingPadProps) {
  const offline = useNet((s) => s.status === 'offline');
  // A sign-in that ran out can't read either (the server would refuse).
  const signInAgain = useAuthStore((s) => s.signInAgain);
  const cantRead = offline || signInAgain;
  const confirm = useConfirmOrNative();
  const [pages, setPages] = useState<PadPage[]>([blankPage()]);
  const [at, setAt] = useState(0);
  const [ink, setInk] = useState<Ink>('black');
  const [erase, setErase] = useState(false);
  const [busy, setBusy] = useState<null | 'read' | 'save'>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ text: string; unclear: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // The dialog renders its content a moment after `open`, so the canvas is
  // tracked as state: sizing runs when it actually appears (review 2026-12-29:
  // the first page was left at the browser's 300×150 and writing came out stretched).
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
  const setCanvas = useCallback((el: HTMLCanvasElement | null) => { canvasRef.current = el; setCanvasEl(el); }, []);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const photoRef = useRef<HTMLInputElement | null>(null);
  /** The stroke being drawn and the one pointer drawing it: other fingers or a
   *  resting palm never join it (review 2026-12-29). */
  const live = useRef<{ id: number; pen: boolean; stroke: PadStroke } | null>(null);
  const penSeen = useRef(false);

  // Fresh pad each time it opens.
  useEffect(() => {
    if (!open) return;
    setPages([blankPage()]); setAt(0); setErase(false); setError(null); setResult(null); penSeen.current = false;
  }, [open]);

  const page = pages[at] ?? pages[0]!;
  // The resize observer redraws later: it must draw the page as it is then.
  const pageRef = useRef(page);
  pageRef.current = page;

  const redraw = () => {
    const c = canvasRef.current;
    const page = pageRef.current;
    if (!c || page.photo) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = c.width / dpr; const h = c.height / dpr;
    drawPage(ctx, live.current ? { ...page, strokes: [...page.strokes, live.current.stroke] } : page, w, h);
  };

  // Size the canvas to its box (sharp on Retina screens) and redraw.
  useEffect(() => {
    const c = canvasRef.current; const wrap = wrapRef.current;
    if (!open || !c || !wrap) return undefined;
    const fit = () => {
      const w = Math.min(wrap.clientWidth, 760);
      const dpr = window.devicePixelRatio || 1;
      c.style.width = `${w}px`; c.style.height = `${w * ASPECT}px`;
      c.width = Math.round(w * dpr); c.height = Math.round(w * ASPECT * dpr);
      redraw();
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(wrap);
    return () => ro?.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, at, page.photo, canvasEl]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(redraw, [pages, at]);

  // Safari: stop the Pencil from scrolling the sheet (fingers still scroll the page around it).
  useEffect(() => {
    const c = canvasRef.current;
    if (!open || !c) return undefined;
    const stop = (e: TouchEvent) => { if (hasStylusTouch(e.touches as unknown as ArrayLike<{ touchType?: string }>)) e.preventDefault(); };
    c.addEventListener('touchstart', stop, { passive: false });
    c.addEventListener('touchmove', stop, { passive: false });
    return () => { c.removeEventListener('touchstart', stop); c.removeEventListener('touchmove', stop); };
  }, [open, at, page.photo, canvasEl]);

  const setPage = (fn: (p: PadPage) => PadPage) => setPages((ps) => ps.map((p, i) => (i === at ? fn(p) : p)));
  const point = (e: ReactPointerEvent<HTMLCanvasElement>) => toPagePoint(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());

  const eraseAt = (p: [number, number], widthPx: number) => {
    const tol = 14 / widthPx;
    setPage((pg) => ({ ...pg, strokes: pg.strokes.filter((s) => !s.pts.some(([x, y]) => Math.hypot(x - p[0], (y - p[1]) * ASPECT) < tol)) }));
  };

  const down = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const pen = e.pointerType === 'pen';
    if (pen) penSeen.current = true;
    if (!shouldDraw(e.pointerType, { fingerDraw: true, penSeen: penSeen.current })) return; // a resting palm after the Pencil
    if (live.current && live.current.id !== e.pointerId) {
      // A second touch while drawing is ignored, except the Pencil arriving
      // while a palm that landed first is "drawing": the palm's line is dropped.
      if (!(pen && !live.current.pen)) return;
      live.current = null;
    }
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    setResult(null);
    if (erase) { eraseAt(point(e), e.currentTarget.clientWidth); return; }
    live.current = { id: e.pointerId, pen, stroke: { color: ink, w: PEN_W, pts: [point(e)] } };
    redraw();
  };
  const move = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (erase && e.buttons) { if (shouldDraw(e.pointerType, { fingerDraw: true, penSeen: penSeen.current })) eraseAt(point(e), e.currentTarget.clientWidth); return; }
    const l = live.current;
    if (!l || l.id !== e.pointerId) return;
    const coalesced = (e.nativeEvent as PointerEvent).getCoalescedEvents?.();
    const events = coalesced?.length ? coalesced : [e.nativeEvent];
    const rect = e.currentTarget.getBoundingClientRect();
    for (const ev of events) addPoint(l.stroke.pts, toPagePoint(ev.clientX, ev.clientY, rect), rect.width);
    redraw();
  };
  const up = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const l = live.current;
    if (!l || l.id !== e.pointerId) return;
    live.current = null;
    setPage((pg) => ({ ...pg, strokes: [...pg.strokes, l.stroke] }));
  };
  /** The system took the touch away (a gesture, an alert): drop the half stroke. */
  const cancel = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (live.current?.id === e.pointerId) { live.current = null; redraw(); }
  };

  const addPhotos = (files: FileList | null) => {
    const picked = Array.from(files ?? []).filter((f) => f.type.startsWith('image/'));
    if (!picked.length) return;
    setResult(null);
    const kept = pages.filter((p) => p.photo || p.strokes.length); // drop an empty sheet
    const room = Math.max(0, MAX_PAGES - kept.length);
    const list = picked.slice(0, room);
    setError(picked.length > room ? `Up to ${MAX_PAGES} pages at a time: ${room ? `the first ${room} photo${room === 1 ? ' was' : 's were'} added` : 'no more photos were added'}.` : null);
    if (!list.length) return;
    const next = [...kept, ...list.map((f) => ({ strokes: [], photo: f }))];
    setPages(next);
    setAt(next.length - list.length);
  };

  const written = pages.filter((p) => p.photo || p.strokes.length);
  const empty = written.length === 0;

  /** A stray tap beside the pad, Escape or Cancel never throws writing away unasked. */
  const tryClose = async () => {
    if (busy) return;
    if (!empty && !(await confirm({
      title: 'Discard your handwriting?', message: 'The pages you wrote will be lost.',
      confirmLabel: 'Discard', cancelLabel: 'Keep writing', danger: true,
    }))) return;
    onClose();
  };

  const read = async () => {
    setBusy('read'); setError(null);
    try {
      const r = await readHandwriting(await pagesToRead(written), hint);
      if (!r.text.trim()) setError('No writing was found on these pages.');
      else setResult({ text: r.text, unclear: r.unclear });
    } catch (err) {
      setError((err as Error).message || 'The writing could not be read. Try again.');
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!onSavePictures) return;
    setBusy('save'); setError(null);
    try {
      // One page at a time: six big photos decoded at once can crash Safari on older iPads.
      const pictures: Blob[] = [];
      for (const p of written) pictures.push(await exportPage(p));
      await onSavePictures(pictures);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => void tryClose()}
      title={title}
      description={result ? 'Check the text before using it.' : 'Write with the Apple Pencil, a stylus or your finger. Add photos of paper notes too.'}
      width={820}
      footer={
        result ? (
          <>
            <button type="button" className="btn" onClick={() => setResult(null)}>Back to the page</button>
            <button type="button" className="btn btn-primary" disabled={!result.text.trim()} onClick={() => { onText?.(result.text.trim()); onClose(); }}>{useLabel}</button>
          </>
        ) : (
          <>
            <button type="button" className="btn" onClick={() => void tryClose()} disabled={!!busy}>Cancel</button>
            {onSavePictures && (
              <button type="button" className="btn" onClick={() => void save()} disabled={empty || !!busy}
                title={saveTitle}>
                {busy === 'save' ? 'Saving…' : saveLabel}
              </button>
            )}
            {onText && (
              <button type="button" className="btn btn-primary" onClick={() => void read()} disabled={empty || !!busy || cantRead}
                title={offline ? 'Reading handwriting needs internet' : signInAgain ? 'Sign in again to read handwriting' : `½ credit a page`}>
                {busy === 'read' ? 'Reading…' : offline ? 'Read my writing (needs internet)' : signInAgain ? 'Read my writing (sign in again)' : 'Read my writing'}
              </button>
            )}
          </>
        )
      }
    >
      {result ? (
        <div className="col" style={{ gap: 8 }}>
          {result.unclear > 0 && <p className="body-sm" role="status" style={{ margin: 0 }}>{unclearNote(result.unclear)}</p>}
          <textarea className="input" rows={14} value={result.text} onChange={(e) => setResult({ ...result, text: e.target.value })}
            style={{ resize: 'vertical', fontFamily: 'inherit', minHeight: 240 }} aria-label="Text read from your writing" />
        </div>
      ) : (
        <div className="col" style={{ gap: 10 }}>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {(Object.keys(INK) as Ink[]).map((k) => (
              <button key={k} type="button" className={`btn btn-sm${!erase && ink === k ? ' btn-primary' : ''}`} aria-pressed={!erase && ink === k}
                onClick={() => { setInk(k); setErase(false); }}>
                <span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, background: INK[k], display: 'inline-block' }} /> {k === 'black' ? 'Black' : 'Blue'}
              </button>
            ))}
            <button type="button" className={`btn btn-sm${erase ? ' btn-primary' : ''}`} aria-pressed={erase} onClick={() => setErase((v) => !v)}>Eraser</button>
            <button type="button" className="btn btn-sm" disabled={!page.strokes.length} onClick={() => setPage((pg) => ({ ...pg, strokes: pg.strokes.slice(0, -1) }))}>Undo</button>
            <button type="button" className="btn btn-sm" disabled={!page.strokes.length && !page.photo}
              onClick={() => { const next = pages.filter((_, i) => i !== at); setAt(Math.max(0, Math.min(at, next.length - 1))); setPages(next.length ? next : [blankPage()]); }}>
              <Icon name="trash" size={12} /> {page.photo ? 'Remove photo' : 'Delete page'}
            </button>
            <span className="spacer" style={{ flex: 1 }} />
            <input ref={photoRef} type="file" accept="image/png,image/jpeg,image/webp" multiple style={{ display: 'none' }}
              onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} />
            <button type="button" className="btn btn-sm" disabled={written.length >= MAX_PAGES} onClick={() => photoRef.current?.click()}><Icon name="upload" size={12} /> Photo of notes</button>
          </div>

          <div ref={wrapRef} style={{ width: '100%', display: 'flex', justifyContent: 'center' }}>
            {page.photo ? (
              <PhotoPreview photo={page.photo} alt={`Page ${at + 1}: photo of notes`} />
            ) : (
              <canvas
                ref={setCanvas}
                role="img"
                aria-label={`Page ${at + 1} for handwriting`}
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={cancel}
                style={{ touchAction: 'none', border: '1px solid var(--border-subtle, #ddd)', borderRadius: 8, background: '#fff', cursor: erase ? 'cell' : 'crosshair' }}
              />
            )}
          </div>

          <div className="row" style={{ gap: 6, alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap' }}>
            {pages.map((_, i) => (
              <button key={i} type="button" className={`btn btn-sm${i === at ? ' btn-primary' : ''}`} aria-current={i === at} onClick={() => setAt(i)}>Page {i + 1}</button>
            ))}
            <button type="button" className="btn btn-sm" disabled={pages.length >= MAX_PAGES}
              onClick={() => { setPages((ps) => [...ps, blankPage()]); setAt(pages.length); }}>
              <Icon name="plus" size={12} /> Add page
            </button>
          </div>
          {error && <p className="body-sm" role="alert" style={{ margin: 0 }}>{error}</p>}
          <span className="sr-only" aria-live="polite">{busy === 'read' ? 'Reading your writing…' : busy === 'save' ? 'Saving the pages…' : ''}</span>
          {onText && offline && <p className="body-sm muted" style={{ margin: 0 }}>No signal: {onSavePictures ? `tap “${saveLabel}” to keep the pages on this device; ` : ''}reading the writing needs internet.</p>}
        </div>
      )}
    </Modal>
  );
}

function PhotoPreview({ photo, alt }: { photo: Blob; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const u = URL.createObjectURL(photo);
    setSrc(u);
    return () => URL.revokeObjectURL(u);
  }, [photo]);
  return src ? <img src={src} alt={alt} style={{ maxWidth: '100%', maxHeight: '70vh', border: '1px solid var(--border-subtle, #ddd)', borderRadius: 8 }} /> : null;
}

/** The button that opens the pad: sits next to Dictate wherever text is typed. */
export function HandwritingButton({ onText, hint, label = 'Write by hand', useLabel }: { onText: (text: string) => void; hint?: string; label?: string; useLabel?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-sm" onClick={() => setOpen(true)} style={{ flexShrink: 0 }}
        title="Write with the Apple Pencil, a stylus or your finger, or add a photo of paper notes. DifAi reads it into text.">
        <Icon name="edit" size={12} /> {label}
      </button>
      <HandwritingPad open={open} onClose={() => setOpen(false)} onText={onText} hint={hint} {...(useLabel ? { useLabel } : {})} />
    </>
  );
}
