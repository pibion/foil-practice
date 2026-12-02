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
      while ($('.opt[data-act="pred"]') && guard++ < 12) {
        const q = $('.opt[data-act="pred"]').getAttribute('data-q');
        const p = P();
        if (q === 'L') click(`.opt[data-q="L"][data-v="${p.a * p.b > 0 ? 'pos' : 'neg'}"]`);
        else if (q === 'X')
          click(
            `.opt[data-q="X"][data-v="${p.a + p.b > 0 ? 'pos' : p.a + p.b < 0 ? 'neg' : 'zero'}"]`,
          );
        else {
          const list = q === 'gx' ? p.optsX : p.optsY;
          click(`.opt[data-q="${q}"][data-v="${list.findIndex((o) => o.ok)}"]`);
        }
      }
    };
    const finishGraph = (label) => {
      answerPreds();
      need($('.graph'), label + ': graph missing');
      need($('[data-act="new"]'), label + ': New problem missing');
    };
    const simplified = () => {
      const p = P();
      return `x^2${fmt(p.a + p.b)}x${fmt(p.a * p.b)}`.replace('+0x', '').replace('-0x', '');
    };

    // ---- FOIL, level 1
    need($('.letter[data-k="F"]'), 'letters missing at start');
    for (const k of ['F', 'O', 'I', 'L']) {
      click(`.letter[data-k="${k}"]`);
      answerPreds();
      const p = P(),
        ans = { F: 'x^2', O: `${p.b}x`, I: `${p.a}x`, L: `${p.a * p.b}` }[k];
      const el = type('#ans', ans);
      if (k === 'F') need(el.value === 'x²', 'live x^2 conversion failed: ' + el.value);
      submit('#ans');
    }
    answerPreds();
    click('button.slot[data-k="O"]');
    click('button.slot[data-k="I"]');
    type('#ans', simplified());
    submit('#ans');
    finishGraph('FOIL');
    click('[data-act="new"]');
    console.log('ok  FOIL through real events');

    // ---- Area
    click('.meth[data-v="box"]');
    need($('.cell'), 'area cells missing');
    for (const k of ['F', 'O', 'I', 'L']) {
      click(`.cell[data-k="${k}"]`);
      answerPreds();
      const p = P();
      type('#ans', { F: 'xx', O: `${p.b}x`, I: `${p.a}x`, L: `${p.a * p.b}` }[k]);
      submit('#ans');
    }
    answerPreds();
    click('.cell[data-act="pick"][data-k="O"]');
    click('.cell[data-act="pick"][data-k="I"]');
    type('#ans', simplified());
    submit('#ans');
    finishGraph('Area');
    click('[data-act="new"]');
    console.log('ok  Area through real events');

    // ---- Distribute
    click('.meth[data-v="dist"]');
    need($('#d1') && $('#d2'), 'split blanks missing');
    {
      const p = P();
      type('#d1', 'x');
      submit('#d1');
      need($('#d1').value === 'x', 'Enter with one blank filled should keep the entry');
      type('#d2', String(p.b));
      submit('#d2');
      need(
        $('#a1') && $('#a2') && $('#a2').disabled,
        'pieces step not shown or second box not locked',
      );
      type('#a1', `x^2${fmt(p.a)}x`);
      submit('#a1');
      need(!$('#a1') && !$('#a2').disabled, 'first piece not accepted');
      type('#a2', `${p.b}x${fmt(p.a * p.b)}`);
      submit('#a2');
    }
    answerPreds();
    click('button.slot[data-k="O"]');
    click('button.slot[data-k="I"]');
    type('#ans', simplified());
    submit('#ans');
    finishGraph('Distribute');
    click('[data-act="new"]');
    console.log('ok  Distribute through real events');

    // ---- Factor
    click('.mode[data-mode="factor"]');
    need($('#fm'), 'factor pair entry missing');
    {
      const p = P();
      type('#fm', String(p.a));
      type('#fn', String(p.b));
      submit('#fm');
      type('#fs', simplified());
      submit('#fs');
      click('[data-act="judge"][data-v="yes"]');
      type('#ans', `(x${fmt(p.a)})(x${fmt(p.b)})`);
      submit('#ans');
    }
    finishGraph('Factor');
    console.log('ok  Factor through real events');

    // ---- Options
    click('.mode[data-mode="foil"]');
    click('#optbtn');
    need(
      !$('#opts').hidden && $('#optbtn').getAttribute('aria-expanded') === 'true',
      'options panel did not open',
    );
    const sq = $('#o-sq');
    sq.checked = true;
    sq.dispatchEvent(new w.Event('change', { bubbles: true }));
    need(P().a === P().b, 'squares option not applied');
    sq.checked = false;
    sq.dispatchEvent(new w.Event('change', { bubbles: true }));
    const fr = $('#o-fr');
    fr.checked = true;
    fr.dispatchEvent(new w.Event('change', { bubbles: true }));
    let sawFraction = false;
    for (let i = 0; i < 12 && !sawFraction; i++) {
      click('[data-act="new"]');
      sawFraction = !!$('.fr');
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
    click('[data-act="new"]');
    click('.meth[data-v="foil"]');
    $('.letter[data-k="F"]').focus();
    $('.letter[data-k="F"]').dispatchEvent(
      new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    );
    need(d.activeElement === $('.letter[data-k="O"]'), 'arrow key did not move to the next letter');
    click('.letter[data-k="F"]');
    click('[data-act="sq"]');
    need($('#ans').value === 'x²', 'x² button gave ' + $('#ans').value);
    wrongTwice('#ans', 'x', '5');
    click('[data-act="show"]');
    need(P().steps.F.done, 'Show me did not finish the step');
    E('session.foil.level = 2');
    click('[data-act="new"]');
    need(P().phase === 'four', 'level 2 not started');
    wrongTwice('#ans', 'x^2+1', 'x^2+2');
    click('[data-act="showfour"]');
    need(P().phase === 'final', 'showfour failed');
    wrongTwice('#ans', 'x^2+1', 'x^2+2');
    click('[data-act="showfinal"]');
    need(P().phase === 'done', 'showfinal failed');
    click('[data-act="pred"][data-q="skip"]');
    need($('.graph'), 'skip to graph failed');
    click('[data-act="steps"]');
    need(E('session.foil.level') === 1 && P().phase === 'foil', 'Bring back the steps failed');
    click('.meth[data-v="dist"]');
    type('#d1', '9');
    type('#d2', '9');
    submit('#d1');
    type('#d1', '8');
    type('#d2', '8');
    submit('#d1');
    click('[data-act="showsplit"]');
    need(P().distribute.stage === 'pieces', 'showsplit failed');
    wrongTwice('#a1', 'x^2+99', 'x^2+98');
    click('[data-act="showpiece"]');
    need(P().distribute.done.p1, 'showpiece failed');
    click('.mode[data-mode="factor"]');
    for (const n of ['997', '998', '999']) {
      type('#fm', n);
      type('#fn', '1');
      submit('#fm');
    }
    click('[data-act="showpair"]');
    need(P().factoring.found, 'showpair failed');
    wrongTwice('#ans', '(x+97)(x+98)', '(x+98)(x+99)');
    click('[data-act="showfactored"]');
    need(P().phase === 'done', 'showfactored failed');
    click('.mode[data-mode="foil"]');
    click('.meth[data-v="foil"]');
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
