// Event-level tests: the real page in a simulated browser.
//
// Run with:
//   npm install --no-save jsdom
//   node tests/events.js
//
// simulate.js calls the page's functions directly. This script goes one step
// further: it loads index.html, style.css and app.js into jsdom and works
// through a problem in each mode and method by clicking buttons, typing into
// answer boxes and submitting forms, so the event handlers are exercised too.
// It also covers the Options panel, every "Show me" button, the x² button,
// arrow-key navigation and "Bring back the steps".
// jsdom does not lay the page out, so appearance still needs a real browser.
const { JSDOM, VirtualConsole } = require('jsdom');
const fs = require('fs'),
  path = require('path');
const dir = path.join(__dirname, '..');
// Inline the local stylesheet and script, and drop external resources (fonts, Desmos), so nothing is fetched.
let page = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
page = page.replace(/<link[^>]*(googleapis|gstatic)[^>]*>\n?/g, '');
page = page.replace(
  '<link rel="stylesheet" href="style.css">',
  () => '<style>' + fs.readFileSync(path.join(dir, 'style.css'), 'utf8') + '</style>',
);
page = page.replace(
  '<script src="app.js"></script>',
  () => '<script>' + fs.readFileSync(path.join(dir, 'app.js'), 'utf8') + '</script>',
);
page = page.replace(/https:\/\/www\.desmos\.com\/api[^'"]*/g, 'about:blank');
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => errors.push(String(e.stack || e).slice(0, 300)));
vc.on('error', (e) => errors.push(String(e)));
Promise.resolve(
  new JSDOM(page, { runScripts: 'dangerously', virtualConsole: vc, pretendToBeVisual: true }),
)
  .then(async (dom) => {
    await new Promise((r) => setTimeout(r, 400));
    const w = dom.window,
      d = w.document,
      $ = (s) => d.querySelector(s),
      app = $('#app');
    const need = (cond, msg) => {
      if (!cond) throw new Error(msg + '\n' + app.innerHTML.slice(0, 600));
    };
    const click = (s) => {
      const el = typeof s === 'string' ? $(s) : s;
      need(el, 'missing ' + s);
      el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    };
    const type = (sel, text) => {
      const el = $(sel);
      need(el, 'missing input ' + sel);
      el.value = text;
      el.dispatchEvent(new w.Event('input', { bubbles: true }));
      return el;
    };
    const submit = (sel) => {
      const el = $(sel);
      need(el, 'missing ' + sel);
      const f = el.form || el.closest('form');
      f.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    };
    const txt = () => app.textContent;
    const P = () => w.eval('problem');
    const fmt = (n) => (n < 0 ? '-' : '+') + Math.abs(n);
    const answerPreds = () => {
      let guard = 0;
      while ($('.choice[data-action="pred"]') && guard++ < 12) {
        const q = $('.choice[data-action="pred"]').getAttribute('data-question');
        const p = P();
        if (q === 'L')
          click(`.choice[data-question="L"][data-value="${p.a * p.b > 0 ? 'pos' : 'neg'}"]`);
        else if (q === 'X')
          click(
            `.choice[data-question="X"][data-value="${p.a + p.b > 0 ? 'pos' : p.a + p.b < 0 ? 'neg' : 'zero'}"]`,
          );
        else {
          const list = q === 'gx' ? p.optsX : p.optsY;
          click(`.choice[data-question="${q}"][data-value="${list.findIndex((o) => o.ok)}"]`);
        }
      }
    };
    const finishGraph = (label) => {
      answerPreds();
      need($('.graph'), label + ': graph missing');
      need($('[data-action="new"]'), label + ': New problem missing');
    };
    const simplified = () => {
      const p = P();
      return `x^2${fmt(p.a + p.b)}x${fmt(p.a * p.b)}`.replace('+0x', '').replace('-0x', '');
    };

    // ---- FOIL, level 1
    need($('.letter[data-letter="F"]'), 'letters missing at start');
    for (const k of ['F', 'O', 'I', 'L']) {
      click(`.letter[data-letter="${k}"]`);
      answerPreds();
      const p = P(),
        ans = { F: 'x^2', O: `${p.b}x`, I: `${p.a}x`, L: `${p.a * p.b}` }[k];
      const el = type('#answer', ans);
      if (k === 'F') need(el.value === 'x²', 'live x^2 conversion failed: ' + el.value);
      submit('#answer');
    }
    answerPreds();
    click('button.term-slot[data-letter="O"]');
    click('button.term-slot[data-letter="I"]');
    type('#answer', simplified());
    submit('#answer');
    finishGraph('FOIL');
    click('[data-action="new"]');
    console.log('ok  FOIL through real events');

    // ---- Area
    click('.method-button[data-value="box"]');
    need($('.area-cell'), 'area cells missing');
    for (const k of ['F', 'O', 'I', 'L']) {
      click(`.area-cell[data-letter="${k}"]`);
      answerPreds();
      const p = P();
      type('#answer', { F: 'xx', O: `${p.b}x`, I: `${p.a}x`, L: `${p.a * p.b}` }[k]);
      submit('#answer');
    }
    answerPreds();
    click('.area-cell[data-action="pick"][data-letter="O"]');
    click('.area-cell[data-action="pick"][data-letter="I"]');
    type('#answer', simplified());
    submit('#answer');
    finishGraph('Area');
    click('[data-action="new"]');
    console.log('ok  Area through real events');

    // ---- Distribute
    click('.method-button[data-value="dist"]');
    need($('#blank-1') && $('#blank-2'), 'split blanks missing');
    {
      const p = P();
      type('#blank-1', 'x');
      submit('#blank-1');
      need($('#blank-1').value === 'x', 'Enter with one blank filled should keep the entry');
      type('#blank-2', String(p.b));
      submit('#blank-2');
      need(
        $('#piece-input-1') && $('#piece-input-2') && $('#piece-input-2').disabled,
        'pieces step not shown or second box not locked',
      );
      type('#piece-input-1', `x^2${fmt(p.a)}x`);
      submit('#piece-input-1');
      need(!$('#piece-input-1') && !$('#piece-input-2').disabled, 'first piece not accepted');
      type('#piece-input-2', `${p.b}x${fmt(p.a * p.b)}`);
      submit('#piece-input-2');
    }
    answerPreds();
    click('button.term-slot[data-letter="O"]');
    click('button.term-slot[data-letter="I"]');
    type('#answer', simplified());
    submit('#answer');
    finishGraph('Distribute');
    click('[data-action="new"]');
    console.log('ok  Distribute through real events');

    // ---- Factor
    click('.mode-button[data-mode="factor"]');
    need($('#pair-first'), 'factor pair entry missing');
    {
      const p = P();
      type('#pair-first', String(p.a));
      type('#pair-second', String(p.b));
      submit('#pair-first');
      type('#pair-expansion', simplified());
      submit('#pair-expansion');
      click('[data-action="judge"][data-value="yes"]');
      type('#answer', `(x${fmt(p.a)})(x${fmt(p.b)})`);
      submit('#answer');
    }
    finishGraph('Factor');
    console.log('ok  Factor through real events');

    // ---- Options
    click('.mode-button[data-mode="foil"]');
    click('#options-button');
    need(
      !$('#options').hidden && $('#options-button').getAttribute('aria-expanded') === 'true',
      'options panel did not open',
    );
    const sq = $('#option-squares');
    sq.checked = true;
    sq.dispatchEvent(new w.Event('change', { bubbles: true }));
    need(P().a === P().b, 'squares option not applied');
    sq.checked = false;
    sq.dispatchEvent(new w.Event('change', { bubbles: true }));
    const fr = $('#option-fractions');
    fr.checked = true;
    fr.dispatchEvent(new w.Event('change', { bubbles: true }));
    let sawFraction = false;
    for (let i = 0; i < 12 && !sawFraction; i++) {
      click('[data-action="new"]');
      sawFraction = !!$('.fraction');
    }
    need(sawFraction, 'no stacked fraction seen with fractions on');
    console.log('ok  Options through real events');
    // ---- Show me buttons, the x² button, arrow keys, and "Bring back the steps"
    const E = (code) => w.eval(code);
    const wrongTwice = (sel, x, y) => {
      type(sel, x);
      submit(sel);
      type(sel, y);
      submit(sel);
    };
    fr.checked = false;
    fr.dispatchEvent(new w.Event('change', { bubbles: true }));
    E(
      'session.foil.level = 1; session.foil.clean = 0; session.foil.rough = 0; session.factor.level = 1; session.factor.clean = 0',
    );
    click('[data-action="new"]');
    click('.method-button[data-value="foil"]');
    $('.letter[data-letter="F"]').focus();
    $('.letter[data-letter="F"]').dispatchEvent(
      new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    );
    need(
      d.activeElement === $('.letter[data-letter="O"]'),
      'arrow key did not move to the next letter',
    );
    click('.letter[data-letter="F"]');
    click('[data-action="sq"]');
    need($('#answer').value === 'x²', 'x² button gave ' + $('#answer').value);
    wrongTwice('#answer', 'x', '5');
    click('[data-action="show"]');
    need(P().steps.F.done, 'Show me did not finish the step');
    E('session.foil.level = 2');
    click('[data-action="new"]');
    need(P().phase === 'four', 'level 2 not started');
    wrongTwice('#answer', 'x^2+1', 'x^2+2');
    click('[data-action="showfour"]');
    need(P().phase === 'final', 'showfour failed');
    wrongTwice('#answer', 'x^2+1', 'x^2+2');
    click('[data-action="showfinal"]');
    need(P().phase === 'done', 'showfinal failed');
    click('[data-action="pred"][data-question="skip"]');
    need($('.graph'), 'skip to graph failed');
    click('[data-action="steps"]');
    need(E('session.foil.level') === 1 && P().phase === 'foil', 'Bring back the steps failed');
    click('.method-button[data-value="dist"]');
    type('#blank-1', '9');
    type('#blank-2', '9');
    submit('#blank-1');
    type('#blank-1', '8');
    type('#blank-2', '8');
    submit('#blank-1');
    click('[data-action="showsplit"]');
    need(P().distribute.stage === 'pieces', 'showsplit failed');
    wrongTwice('#piece-input-1', 'x^2+99', 'x^2+98');
    click('[data-action="showpiece"]');
    need(P().distribute.done.p1, 'showpiece failed');
    click('.mode-button[data-mode="factor"]');
    for (const n of ['997', '998', '999']) {
      type('#pair-first', n);
      type('#pair-second', '1');
      submit('#pair-first');
    }
    click('[data-action="showpair"]');
    need(P().factoring.found, 'showpair failed');
    wrongTwice('#answer', '(x+97)(x+98)', '(x+98)(x+99)');
    click('[data-action="showfactored"]');
    need(P().phase === 'done', 'showfactored failed');
    click('.mode-button[data-mode="foil"]');
    click('.method-button[data-value="foil"]');
    console.log('ok  Show me, x², arrow keys, and level reset through real events');
    if (errors.length) {
      console.log('PAGE ERRORS:\n' + errors.join('\n'));
      process.exit(1);
    }
    console.log('all ok');
  })
  .catch((e) => {
    console.log('FAILED: ' + e.message.slice(0, 900));
    if (errors.length) console.log(errors.join('\n'));
    process.exit(1);
  });
