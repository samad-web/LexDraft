// What stands around the text of a guide (build-docs/features/blog-manager.md): "Download as PDF" in DifAi's
// letterhead, comments, a private note to us, and the count of what readers do.
// All of it is hidden until the script runs, and every call to the server may fail without a trace:
// the guide itself never depends on it.

const LOCAL = '<span class="gt-note">This stays on your device. We do not receive it.</span>';

/** The emoji buttons; the same list as GUIDE_REACTIONS in packages/types/src/blog-manager.ts (a test compares them). */
export const REACTIONS = [
  ['love', '\u{1F60D}', 'Loved it'],
  ['helpful', '\u{1F44D}', 'Helpful'],
  ['confused', '\u{1F914}', 'Still confused'],
  ['not_helpful', '\u{1F44E}', 'Not helpful'],
];
const moodHtml = (place, ask) => `<div class="gt-mood" data-place="${place}" role="group" aria-label="${ask}"><p class="gt-ask">${ask}</p>
<div class="gt-faces">${REACTIONS.map(([id, face, word]) => `<button type="button" class="gt-face" data-mood="${id}" aria-pressed="false"><span aria-hidden="true">${face}</span>${word}</button>`).join('')}</div>
<p class="gt-say" role="status"></p></div>`;

/** After the text of the guide. */
export const toolsHtml = (slug, interactive) => `<section class="gt" id="mood" hidden data-nosnippet>
${moodHtml('guide', 'Was this guide helpful?')}${interactive ? `\n<template id="mood-check">${moodHtml('check', 'Was this test helpful?')}</template>` : ''}
</section>
<section class="gt" id="take-it" data-slug="${slug}" hidden data-nosnippet>
<p class="gt-h" role="heading" aria-level="2">Download this guide as a PDF</p>
<p>Take it to court or share it with your juniors. Choose what goes in.</p>
<form class="gt-pdf" data-clarity-mask="true">
<label class="gt-tick"><input type="checkbox" name="guide" checked /> The full guide</label>
${interactive ? '<label class="gt-tick"><input type="checkbox" name="answers" checked /> My answers from this page</label>\n' : ''}<label class="gt-lab">Your name or your office (optional)<input type="text" name="name" maxlength="80" autocomplete="off" /></label>
<label class="gt-lab">Your own notes (optional)<textarea name="notes" rows="4" maxlength="6000"></textarea></label>
${LOCAL}
<div class="gt-row"><button type="submit" class="btn gt-b">Download PDF</button><button type="button" class="gt-b gt-plain" data-share>Share the link</button></div>
<p class="gt-say" role="status"></p>
</form></section>
<section class="gt" id="comments" hidden data-nosnippet>
<p class="gt-h" role="heading" aria-level="2">Comments and questions</p>
<div class="gt-list"></div>
<form class="gt-talk" data-clarity-mask="true">
<label class="gt-lab">Your name<input type="text" name="name" required minlength="2" maxlength="60" autocomplete="name" /></label>
<label class="gt-lab">Your comment or question<textarea name="body" required minlength="5" maxlength="1500" rows="4"></textarea></label>
<label class="gt-trap" aria-hidden="true">Website<input type="text" name="website" tabindex="-1" autocomplete="off" /></label>
<span class="gt-note">We read every comment before it shows here. Please do not write client names or case details.</span>
<div class="gt-row"><button type="submit" class="btn gt-b">Send comment</button></div>
<p class="gt-say" role="status"></p>
</form></section>`;

/** Under the short answer at the top of the page. */
export const TOOLS_TOP = '<p class="gt-top" hidden data-nosnippet><a href="#take-it">Download as PDF</a><a href="#comments">Comments</a></p>';

/** Runs inline, so it must stay self-contained. `src`: the built PDF maker. */
export function runGuideTools(w, src) {
  var d = w.document, box = d.getElementById('take-it');
  if (!box) return;
  var slug = box.getAttribute('data-slug'), n = w.navigator, base = '/api/guides/';
  var make = function (tag, cls, text) { var e = d.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  var mine = { check: [], path: null, need: null }, lastNeed = '';
  var quiet = function () {
    try { return n.globalPrivacyControl === true || n.doNotTrack === '1' || w.doNotTrack === '1' || w.localStorage.getItem('difai-track-off') === '1'; } catch (e) { return true; }
  };
  var vid = function () { try { return (!quiet() && w.localStorage.getItem('difai-vid')) || ''; } catch (e) { return ''; } };
  /** Counts one thing the reader did, under the same random ids as the page views (track.mjs). */
  var count = function (e) {
    try {
      var v = vid(), s = JSON.parse(w.sessionStorage.getItem('difai-sid') || 'null');
      if (!v || !s || !s.id) return;
      var b = { vid: v, sid: s.id, slug: slug, kind: e.kind };
      if (e.q) b.q = e.q;
      if (e.choice) b.choice = e.choice;
      if (typeof e.ok === 'boolean') b.ok = e.ok;
      var body = JSON.stringify(b), sent = false;
      try { sent = !!(n.sendBeacon && n.sendBeacon(base + 'events', new w.Blob([body], { type: 'text/plain' }))); } catch (x) {}
      if (!sent && w.fetch) w.fetch(base + 'events', { method: 'POST', body: body, keepalive: true, headers: { 'content-type': 'text/plain' } }).catch(function () {});
    } catch (x) {}
  };
  var post = function (path, body) {
    return w.fetch(base + slug + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) {
      if (r.ok) return;
      throw new Error(r.status === 429 ? 'Too many messages came from this network. Please try again in an hour.' : 'This could not be sent. Please try again in a minute.');
    }, function () { throw new Error('No connection. Please try again when you are online.'); });
  };
  /** Sends a form once, says how it went, and keeps the text if it failed. */
  var send = function (form, path, body, thanks) {
    var b = form.querySelector('[type=submit]'), say = form.querySelector('.gt-say');
    if (b.disabled) return;
    b.disabled = true;
    say.textContent = 'Sending...';
    post(path, body).then(function () { form.reset(); say.textContent = thanks; }, function (e) { say.textContent = e.message; }).then(function () { b.disabled = false; });
  };

  d.addEventListener('difai:guide', function (ev) {
    var e = ev.detail;
    if (e.kind === 'check') mine.check.push(e.text);
    if (e.kind === 'path') mine.path = e.text;
    if (e.kind === 'need') { mine.need = e.text; lastNeed = e.choice; askMore(); }
    if (e.kind === 'check_done') moodAfterTest();
    count(e);
  });

  // The emoji buttons: one reaction per place, which the reader may change.
  function wireMood(el) {
    var say = el.querySelector('.gt-say'), faces = [].slice.call(el.querySelectorAll('.gt-face')), more = null, last = '';
    faces.forEach(function (b) {
      b.addEventListener('click', function () {
        var mood = b.getAttribute('data-mood'), bad = mood === 'confused' || mood === 'not_helpful';
        if (mood === last) return;
        last = mood;
        faces.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        count({ kind: 'reaction', q: el.getAttribute('data-place'), choice: mood });
        say.textContent = quiet() ? 'Thank you. This browser asks not to be counted, so we did not record it.' : bad ? 'Thank you for telling us.' : 'Thank you. Glad it helped.';
        if (bad && !more) { more = noteForm('What was missing or unclear? We will fix it.', function () { return last; }); el.appendChild(more); }
        if (more) more.hidden = !bad;
      });
    });
  }
  var moodShown = false;
  function moodAfterTest() {
    var t = d.getElementById('mood-check'), at = d.querySelector('[data-ia=check]');
    if (moodShown || !t || !at) return;
    moodShown = true;
    at.appendChild(t.content.cloneNode(true));
    wireMood(at.querySelector('.gt-mood'));
  }

  // A private note to us: after a need is picked, and after "Still confused" or "Not helpful".
  var asked = false;
  function askMore() {
    var need = d.querySelector('[data-ia=need]');
    if (asked || !need) return;
    asked = true;
    need.appendChild(noteForm('Is something else slowing you down? Tell us, and we will try to help.', function () { return lastNeed; }));
  }
  function noteForm(ask, choice) {
    var f = make('form', 'gt-more'), l = make('label', 'gt-lab', ask);
    var t = make('textarea'), trap = make('input'), b = make('button', 'btn gt-b', 'Send'), row = make('div', 'gt-row'), say = make('p', 'gt-say');
    f.setAttribute('data-clarity-mask', 'true');
    t.name = 'body'; t.required = true; t.minLength = 5; t.maxLength = 1500; t.rows = 3;
    trap.name = 'website'; trap.type = 'text'; trap.tabIndex = -1; trap.autocomplete = 'off'; trap.className = 'gt-trap'; trap.setAttribute('aria-hidden', 'true');
    b.type = 'submit'; say.setAttribute('role', 'status');
    l.appendChild(t); f.appendChild(l); f.appendChild(trap);
    f.appendChild(make('span', 'gt-note', 'Only the DifAi team reads this. Please do not write client names or case details.'));
    row.appendChild(b); f.appendChild(row); f.appendChild(say);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      send(f, '/responses', { body: t.value.trim(), choice: quiet() ? undefined : choice(), website: trap.value }, 'Thank you. The DifAi team will read it.');
    });
    return f;
  }

  // The PDF.
  var pdf = box.querySelector('form'), said = pdf.querySelector('.gt-say');
  pdf.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = pdf.elements, b = pdf.querySelector('[type=submit]');
    var parts = { guide: f.guide.checked, answers: !!(f.answers && f.answers.checked), notes: !!f.notes.value.trim() };
    var has = mine.check.length || mine.path || mine.need;
    if (!parts.guide && !parts.notes && !(parts.answers && has)) {
      said.textContent = parts.answers ? 'Answer a question on this page first, or tick the full guide.' : 'Tick at least one part, or write a note.';
      return;
    }
    b.disabled = true;
    said.textContent = 'Making your PDF...';
    import(src).then(function (m) { return m.download({ slug: slug, parts: parts, name: f.name.value, notes: f.notes.value, answers: mine }); }).then(function () {
      said.textContent = 'Your PDF is ready. Look in your downloads.';
      count({ kind: 'pdf', choice: ['guide', 'answers', 'notes'].filter(function (k) { return parts[k] && (k !== 'answers' || has); }).join('+') });
    }, function () { said.textContent = 'The PDF could not be made. Please try again.'; }).then(function () { b.disabled = false; });
  });
  pdf.querySelector('[data-share]').addEventListener('click', function () {
    var url = 'https://difai.in/' + slug, done = function (t) { return function () { said.textContent = t; count({ kind: 'share' }); }; };
    if (n.share) n.share({ title: d.querySelector('h1').textContent, url: url }).then(done(''), function () {});
    else if (n.clipboard) n.clipboard.writeText(url).then(done('Link copied.'), function () { said.textContent = url; });
    else said.textContent = url;
  });

  // Comments: shown only when the server answers.
  var talk = d.getElementById('comments'), list = talk.querySelector('.gt-list'), form = talk.querySelector('form');
  var day = function (iso) { try { return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(iso)); } catch (e) { return ''; } };
  var one = function (who, at, body, cls) {
    var a = make('div', cls), h = make('p', 'gt-who', who);
    h.appendChild(make('span', '', day(at)));
    a.appendChild(h);
    a.appendChild(make('p', 'gt-body', body));
    return a;
  };
  var load = function () {
    w.fetch(base + slug + '/comments').then(function (r) { if (!r.ok) throw new Error(); return r.json(); }).then(function (j) {
      (j.items || []).forEach(function (c) {
        var a = one(c.name, c.at, c.body, 'gt-c');
        (c.replies || []).forEach(function (r) { a.appendChild(one('DifAi', r.at, r.body, 'gt-r')); });
        list.appendChild(a);
      });
      if (!list.children.length) list.appendChild(make('p', '', 'No comments yet. Ask the first question.'));
      talk.hidden = false;
      top.lastChild.hidden = false;
    }).catch(function () {});
  };
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = form.elements;
    send(form, '/comments', { name: f.name.value.trim(), body: f.body.value.trim(), website: f.website.value }, 'Thank you. Your comment will show here after we have read it.');
  });

  var top = d.querySelector('.gt-top');
  wireMood(d.querySelector('#mood .gt-mood'));
  d.getElementById('mood').hidden = false;
  box.hidden = false;
  top.hidden = false;
  top.lastChild.hidden = true;
  load();
}

export const toolsSnippet = (src) => `(${runGuideTools.toString()})(window,${JSON.stringify(src)});`;

export const TOOLS_CSS = `
.gt{border:1px solid var(--ink);border-radius:12px;padding:20px 24px;margin:32px 0}
.gt [hidden],.gt[hidden],.gt-top[hidden],.gt-top [hidden]{display:none}
.gt-h{font:600 22px/1.25 Georgia,'Times New Roman',serif;margin:0 0 8px}
.gt-top{display:flex;gap:20px;margin:-4px 0 20px}
.gt-top a{display:inline-flex;align-items:center;min-height:44px;font-weight:600}
.gt-tick{display:flex;align-items:center;gap:10px;min-height:44px;cursor:pointer}
.gt-tick input{width:20px;height:20px;accent-color:var(--ink)}
.gt-lab{display:block;font-weight:600;margin:12px 0}
.gt-lab input,.gt-lab textarea{display:block;width:100%;margin-top:6px;padding:11px 12px;border:1px solid var(--muted);border-radius:8px;background:var(--paper);color:var(--ink);font:400 16px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
.gt-lab input:focus-visible,.gt-lab textarea:focus-visible,.gt-b:focus-visible,.gt-tick input:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.gt-note{display:block;font-size:14px;color:var(--muted)}
.gt-row{display:flex;flex-wrap:wrap;gap:12px;margin-top:16px}
.gt-b{min-height:44px;border:1px solid var(--ink);border-radius:8px;padding:10px 18px;font:inherit;font-weight:600;cursor:pointer}
.gt-b:disabled{opacity:.6;cursor:default}
.gt-plain{background:none;color:inherit}
.gt-say{margin:10px 0 0;min-height:1.6em}
.gt-trap{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
.gt-ask{font-weight:600;font-size:18px;margin:0 0 10px}
.gt-faces{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
.gt-face{display:flex;flex-direction:column;align-items:center;gap:4px;min-height:76px;padding:10px 6px;border:1px solid var(--muted);border-radius:10px;background:none;color:inherit;font:600 14px/1.3 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;text-align:center;cursor:pointer}
.gt-face span{font-size:28px;line-height:1.1}
.gt-face:hover{border-color:var(--ink)}
.gt-face:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.gt-face[aria-pressed=true]{background:var(--ink);color:var(--paper);border-color:var(--ink)}
.ia .gt-mood{border-top:1px solid var(--line);margin-top:16px;padding-top:16px}
.gt-c{border-top:1px solid var(--line);padding:12px 0}
.gt-r{border-left:3px solid var(--ink);margin:10px 0 0;padding-left:14px}
.gt-who{font-weight:600;margin:0}
.gt-who span{font-weight:400;font-size:14px;color:var(--muted);margin-left:10px}
.gt-body{margin:4px 0;white-space:pre-line;overflow-wrap:anywhere}
.gt-more{border-top:1px solid var(--line);margin-top:8px;padding-top:4px}
@media (max-width:640px){.gt-faces{grid-template-columns:repeat(2,1fr)}.gt{padding:16px}.gt-b{flex:1 1 140px}}`;
