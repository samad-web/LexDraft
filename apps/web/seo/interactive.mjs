// Interactive parts of a guide (build-docs/features/interactive-guides.md): a short practice check,
// a yes / no path and one question about the reader's own work.
//
// Everything is in the HTML the server sends: without JavaScript the reader sees every option and can
// open each answer. The script only turns that into tap-and-see. Nothing is sent or stored: the
// answers stay on the page.
//
// Every legal statement here must already be in the guide it belongs to, with its source there.

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** slug -> { check, path, need }. `before`: the h2 (its text) the block is placed in front of. */
export const INTERACTIVE = {
  'police-statements-sections-180-181-bnss': {
    check: {
      before: 'What do Sections 180 and 181 BNSS say?',
      title: 'Three questions from a trial: what would you do?',
      intro: 'The shopkeeper tells the court he saw the face of the accused. His police statement says the man\'s face was covered. You appear for the accused.',
      questions: [
        {
          q: 'You want to use that line. What comes first?',
          options: [
            { t: 'Keep it for the final hearing and argue it then', why: 'Too late. A line that was never put to the witness cannot be used against him at the final hearing.' },
            { t: 'Read the exact line to him in cross-examination and get it recorded', ok: true, why: 'Yes. Section 148 BSA says his attention must be called to that part before the writing can be proved.' },
            { t: 'Ask the investigating officer to confirm it', why: 'That step may come later. The witness must be shown the line first.' },
          ],
        },
        {
          q: 'He denies saying it. Is the contradiction proved now?',
          options: [
            { t: 'Yes, the police statement speaks for itself', why: 'No. The statement has to be duly proved, and the witness has just denied it.' },
            { t: 'Not yet. The investigating officer must be asked about the same passage', ok: true, why: 'Yes. When the officer says the witness made that statement, the contradiction is proved. This step is easy to miss.' },
            { t: 'No, and it can never be proved after a denial', why: 'It can. The officer who recorded the statement can prove it.' },
          ],
        },
        {
          q: 'Another witness turns hostile. His police statement names the accused. Can the court convict on that statement?',
          options: [
            { t: 'Yes, if the investigating officer proves it', why: 'No. Proof of the statement only shows that he said something different earlier. It does not make the earlier version evidence.' },
            { t: 'No. It can only shake his credit', ok: true, why: 'Yes. In Naresh v. State of Haryana (November 2026) the Supreme Court said it "cannot show that what he told the police is true".' },
            { t: 'Yes, if he signed it', why: 'No. Section 181(1) says the statement shall not be signed at all.' },
          ],
        },
      ],
      done: ['Read the steps below before your next cross-examination.', 'One slip. The steps below show where it goes wrong.', 'You know this well. Use the path below to check a live matter.'],
    },
    path: {
      before: 'Which statements fall outside the Section 181 bar?',
      title: 'Is your contradiction proved? Follow the path',
      intro: 'Think of one witness in a matter you have now.',
      start: 'witness',
      steps: {
        witness: { q: 'Was the exact passage read to the witness and recorded?', yes: 'admit', no: 'notput' },
        admit: { q: 'Did he admit saying it?', yes: 'proved', no: 'officer' },
        officer: { q: 'Was the same passage put to the investigating officer, and did he confirm it?', yes: 'provedio', no: 'notio' },
      },
      ends: {
        notput: { ok: false, h: 'Not proved', t: 'The court cannot rely on it. If it matters to the case, consider asking the court to recall the witness.' },
        proved: { ok: true, h: 'Proved', t: 'Nothing more is needed. Note the page of the deposition for the final hearing.' },
        provedio: { ok: true, h: 'Proved', t: 'You can argue it at the final hearing. It goes to the credit of the witness, not to what happened.' },
        notio: { ok: false, h: 'Not proved yet', t: 'Put the marked passage to the officer when he is examined. If his evidence is over, consider asking the court to recall him.' },
      },
    },
    need: {
      before: 'What mistakes do advocates make with police statements?',
      q: 'Which part of this takes most of your time?',
      intro: 'Pick one and see what to do about it.',
      options: [
        { t: 'Finding the differences between the statement and the deposition', a: 'Make two columns: the police statement on one side, the deposition on the other, with one fact in each row. Mark new facts as well as changed ones, because an omission can also be a contradiction.', href: '/examination-of-witnesses-bsa', link: 'How to plan the cross-examination' },
        { t: 'Getting copies of all the statements', a: 'Check the list of witnesses in the police report against the copies you received. Under Section 230 BNSS the accused is to get the statements of the prosecution witnesses, except a part the police asked to exclude.', href: '/section-230-bnss', link: 'Read Section 230 BNSS' },
        { t: 'Remembering what was put to which witness', a: 'Keep one sheet for each matter: witness, passage, admitted or denied, put to the officer or not. Before the officer is examined, every "denied" row needs a tick in the last column.', href: '/advocate-diary', link: 'Keep it with the case in an advocate diary' },
      ],
    },
  },
};

function checkHtml(c) {
  return `<h2>${esc(c.title)}</h2><section class="ia" data-ia="check" data-done="${esc(JSON.stringify(c.done))}">
<p>${esc(c.intro)}</p>
${c.questions
  .map((q, i) => `<div class="ia-q"><p class="ia-ask" id="ia-q${i}"><span class="ia-n">${i + 1} of ${c.questions.length}</span> ${esc(q.q)}</p>
<ul class="ia-opts" aria-labelledby="ia-q${i}">${q.options.map((o) => `<li data-t="${esc(o.t)}"${o.ok ? ' data-ok' : ''}><details><summary>${esc(o.t)}</summary><p>${esc(o.why)}</p></details></li>`).join('')}</ul></div>`)
  .join('\n')}
<p class="ia-end" role="status" hidden></p></section>`;
}

function pathHtml(p) {
  const target = (k) => (p.steps[k] ? `go to question ${Object.keys(p.steps).indexOf(k) + 1}` : `${p.ends[k].h}. ${p.ends[k].t}`);
  return `<h2>${esc(p.title)}</h2><section class="ia" data-ia="path">
<p>${esc(p.intro)}</p>
<ol class="ia-path">${Object.entries(p.steps)
    .map(([k, s]) => `<li data-k="${k}"${k === p.start ? ' data-start' : ''}><p class="ia-ask">${esc(s.q)}</p>
<ul>${['yes', 'no'].map((a) => `<li data-a="${a}" data-to="${s[a]}"${p.ends[s[a]] ? ` data-end="${p.ends[s[a]].ok ? 'ok' : 'stop'}"` : ''}><strong>${a === 'yes' ? 'Yes' : 'No'}:</strong> <span>${esc(target(s[a]))}</span></li>`).join('')}</ul></li>`)
    .join('')}</ol>
<p class="ia-end" role="status" hidden></p></section>`;
}

function needHtml(n) {
  return `<h2>${esc(n.q)}</h2><section class="ia" data-ia="need">
<p>${esc(n.intro)}</p>
<ul class="ia-opts">${n.options
    .map((o) => `<li><details><summary>${esc(o.t)}</summary><p>${esc(o.a)} <a href="${esc(o.href)}">${esc(o.link)}</a></p></details></li>`)
    .join('')}</ul></section>`;
}

/** The guide's body with its interactive blocks in place. A guide without any comes back unchanged. */
export function withInteractive(slug, body) {
  const d = INTERACTIVE[slug];
  if (!d) return body;
  let out = body;
  for (const [block, html] of [[d.check, checkHtml], [d.path, pathHtml], [d.need, needHtml]]) {
    if (!block) continue;
    const at = `<h2>${block.before}</h2>`;
    if (out.split(at).length !== 2) throw new Error(`interactive: ${slug} has no single heading "${block.before}"`);
    out = out.replace(at, () => `${html(block)}\n${at}`);
  }
  return out;
}

/** Turns the plain blocks into tap-and-see. Runs inline (INTERACTIVE_SNIPPET serialises it), so it must
 * stay self-contained: no imports, no outer variables. */
export function runInteractive(w) {
  var d = w.document;
  var all = function (el, s) { return [].slice.call(el.querySelectorAll(s)); };
  var make = function (tag, cls, text) { var e = d.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  all(d, '[data-ia]').forEach(function (box) {
    var kind = box.getAttribute('data-ia');
    var end = box.querySelector('.ia-end');
    // Only one answer open at a time.
    if (kind === 'need') {
      var items = all(box, 'details');
      items.forEach(function (x) {
        x.addEventListener('toggle', function () { if (x.open) items.forEach(function (y) { if (y !== x) y.open = false; }); });
      });
    }
    if (kind === 'check') {
      var qs = all(box, '.ia-q'), right = 0;
      var done = JSON.parse(box.getAttribute('data-done'));
      qs.forEach(function (q, i) {
        q.hidden = i > 0;
        var lis = all(q, 'li'), said = make('p', 'ia-why'), next = make('button', 'btn ia-next', i + 1 < qs.length ? 'Next question' : 'See how you did');
        said.setAttribute('role', 'status');
        next.type = 'button';
        next.hidden = true;
        lis.forEach(function (li) {
          var why = li.querySelector('p').textContent, ok = li.hasAttribute('data-ok'), b = make('button', 'ia-b', li.getAttribute('data-t'));
          b.type = 'button';
          li.textContent = '';
          li.appendChild(b);
          b.addEventListener('click', function () {
            if (!next.hidden) return;
            if (ok) right++;
            lis.forEach(function (o) {
              var ob = o.querySelector('button');
              ob.setAttribute('aria-disabled', 'true');
              if (o.hasAttribute('data-ok')) { ob.className += ' ia-ok'; ob.appendChild(make('span', 'ia-tag', 'Right answer')); }
              else if (o === li) { ob.className += ' ia-no'; ob.appendChild(make('span', 'ia-tag', 'Your answer')); }
            });
            said.textContent = why;
            next.hidden = false;
          });
        });
        next.addEventListener('click', function () {
          q.hidden = true;
          if (qs[i + 1]) {
            qs[i + 1].hidden = false;
            qs[i + 1].querySelector('button').focus();
          } else {
            end.textContent = right + ' of ' + qs.length + ' right. ' + done[right === qs.length ? 2 : right === qs.length - 1 ? 1 : 0];
            end.hidden = false;
            end.tabIndex = -1;
            end.focus();
          }
        });
        q.appendChild(said);
        q.appendChild(next);
      });
    }
    if (kind === 'path') {
      var steps = all(box, '.ia-path > li'), again = make('button', 'ia-again', 'Start again');
      again.type = 'button';
      var reset = function () {
        steps.forEach(function (s) {
          s.hidden = !s.hasAttribute('data-start');
          all(s, 'button').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
        });
        end.hidden = true;
        again.hidden = true;
      };
      steps.forEach(function (s, i) {
        all(s, 'ul > li').forEach(function (li) {
          var yes = li.getAttribute('data-a') === 'yes', to = li.getAttribute('data-to'), stop = li.getAttribute('data-end'), text = li.querySelector('span').textContent;
          var b = make('button', 'ia-b', yes ? 'Yes' : 'No');
          b.type = 'button';
          li.textContent = '';
          li.appendChild(b);
          b.addEventListener('click', function () {
            steps.forEach(function (o, n) { if (n > i) { o.hidden = true; all(o, 'button').forEach(function (x) { x.setAttribute('aria-pressed', 'false'); }); } });
            all(s, 'button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
            again.hidden = false;
            end.hidden = !stop;
            if (stop) { end.textContent = text; end.className = 'ia-end ia-' + stop; }
            else steps.forEach(function (o) { if (o.getAttribute('data-k') === to) o.hidden = false; });
          });
        });
      });
      again.addEventListener('click', function () { reset(); steps[0].querySelector('button').focus(); });
      box.appendChild(again);
      reset();
    }
    box.className += ' ia-on';
  });
}

export const INTERACTIVE_SNIPPET = `(${runInteractive.toString()})(window);`;

export const INTERACTIVE_CSS = `
.ia{border:2px solid var(--ink);border-radius:12px;padding:20px 24px;margin:16px 0 32px}
.ia>p:first-child{margin-top:0}
.ia [hidden]{display:none}
.ia-ask{font-weight:600;font-size:18px;margin:16px 0 10px}
.ia-n{display:block;font-size:14px;font-weight:400;color:var(--muted)}
.ia-opts{list-style:none;padding:0;margin:0}
.ia-path>li>ul{padding-left:20px}
.ia-on .ia-path{list-style:none;padding:0;margin:0}
.ia-on .ia-path>li{border-left:3px solid var(--ink);padding:2px 0 14px 16px}
.ia-on .ia-path>li>ul{list-style:none;padding:0;margin:0;display:flex;gap:10px}
.ia-on .ia-path>li>ul>li{flex:1;max-width:160px}
.ia-b{display:block;width:100%;min-height:48px;margin:0 0 10px;padding:12px 16px;border:1px solid var(--ink);border-radius:8px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.ia-b:hover{background:var(--line)}
.ia-b:focus-visible,.ia-next:focus-visible,.ia-again:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.ia-b[aria-pressed=true],.ia-b.ia-ok{background:var(--ink);color:var(--paper)}
.ia-b[aria-disabled=true]{cursor:default}
.ia-b.ia-no{border-style:dashed}
.ia-tag{display:block;font-size:13px;font-weight:600}
.ia-why:empty{display:none}
.ia-next{border:0;font:inherit;font-weight:600;min-height:44px;cursor:pointer}
.ia-again{border:0;background:none;color:inherit;font:inherit;text-decoration:underline;min-height:44px;padding:0;cursor:pointer}
.ia-end{font-size:18px;font-weight:600;margin:8px 0}
@media (max-width:640px){.ia{padding:16px}}`;
