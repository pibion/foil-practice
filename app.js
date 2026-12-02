// ======================================================================
// OVERVIEW
// All state lives in three objects:
//   session  what the student has chosen: mode ('foil' = Multiply, 'factor'),
//            method ('foil', 'box' = Area, 'dist' = Distribute), and a level
//            for each mode.
//   options  the Options panel: squares only, include fractions.
//   problem  the current problem: the two numbers a and b in (x + a)(x + b),
//            the phase, and everything typed so far. newProblem() rebuilds it.
//
// Phases, in order.
//   Multiply: 'foil' (find the four products; all three methods use this
//   phase) or 'four' (level 2, all four at once), then 'pick' (choose the
//   like terms), 'final' (type the simplified answer), 'done'.
//   Factor: 'pairs' (test factor pairs) or 'ffinal' (level 2), then 'done'.
//
// render() redraws the whole work area from these three objects after every
// action. Event handlers at the bottom call a check...() function, then
// render().
//
// Numbers are plain JS numbers. Fractions are kept exact by rounding every
// result through nz(); fmtAbs() turns a number back into text like "3/2".
//
// tests/simulate.js drives hundreds of random problems through this code.
// ======================================================================
const ORDER = ['F', 'O', 'I', 'L'];
const NAMES = { F: 'First', O: 'Outer', I: 'Inner', L: 'Last' };
let problem = {};
let focusPiece = null;
let focusBlank = 'd1';
const session = {
  mode: 'foil',
  method: 'foil',
  foil: { level: 1, clean: 0, rough: 0, max: 3 },
  factor: { level: 1, clean: 0, rough: 0, max: 2 },
};

// ======================================================================
// NUMBERS AND FORMATTING
// ======================================================================
const options = { squares: false, fractions: false };
function nz(x) {
  return Math.round(x * 3600) / 3600;
}
function frac(x) {
  x = Math.abs(x);
  for (let d = 1; d <= 3600; d++) {
    const n = x * d;
    if (Math.abs(n - Math.round(n)) < 1e-7) return { n: Math.round(n), d };
  }
  return { n: Math.round(x * 3600), d: 3600 };
}
function fmtAbs(x) {
  const f = frac(x);
  return f.d === 1 ? `${f.n}` : `${f.n}/${f.d}`;
}
function sayAbs(x) {
  const f = frac(x);
  return f.d === 1 ? `${f.n}` : `${f.n} over ${f.d}`;
}
function ltx(x) {
  const f = frac(x);
  return f.d === 1 ? `${f.n}` : `\\frac{${f.n}}{${f.d}}`;
}
function toNum(raw) {
  const t = String(raw).replace(/\s+/g, '').replace(/[−–—]/g, '-'),
    m = /^([+-]?)(\d+(?:\.\d+)?)(?:\/(\d+))?$/.exec(t);
  if (!m || (m[3] && +m[3] === 0)) return null;
  const v = +m[2] / (m[3] ? +m[3] : 1);
  return nz(m[1] === '-' ? -v : v);
}
function gcd(a, b) {
  return b ? gcd(b, a % b) : a;
}
function rint(max) {
  const n = 1 + Math.floor(Math.random() * max);
  return Math.random() < 0.5 ? -n : n;
}
function rfrac(halves) {
  let ds = halves ? [2, 2, 2, 3, 4] : [2, 2, 3, 4, 5],
    d = ds[Math.floor(Math.random() * ds.length)],
    n;
  do {
    n = 1 + Math.floor(Math.random() * (d === 2 ? 9 : 7));
  } while (gcd(n, d) !== 1);
  return nz(((Math.random() < 0.5 ? -1 : 1) * n) / d);
}
function rnd() {
  return rint(12);
}
function mag(c, pow) {
  const m = Math.abs(c);
  if (pow === 0) return fmtAbs(m);
  return `${m === 1 ? '' : fmtAbs(m)}x${pow === 2 ? '²' : ''}`;
}
function signed(c, pow) {
  return (c < 0 ? '−' : '') + mag(c, pow);
}
function joined(c, pow) {
  return (c < 0 ? '− ' : '+ ') + mag(c, pow);
}
function fac(n) {
  return n < 0 ? `(−${fmtAbs(n)})` : fmtAbs(n);
}
function poly(c) {
  let out = '';
  for (let p = 2; p >= 0; p--) {
    if (c[p] === 0) continue;
    out += out ? ` ${joined(c[p], p)}` : signed(c[p], p);
  }
  return out || '0';
}
function def(k) {
  const a = problem.a,
    b = problem.b;
  if (k === 'F') return { t: ['x1', 'x2'], l: 'x', r: 'x', pow: 2, coef: 1 };
  if (k === 'O') return { t: ['x1', 'b'], l: 'x', r: fac(b), pow: 1, coef: b };
  if (k === 'I') return { t: ['a', 'x2'], l: fac(a), r: 'x', pow: 1, coef: a };
  return { t: ['a', 'b'], l: fac(a), r: fac(b), pow: 0, coef: nz(a * b) };
}
function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
function toSup(n) {
  return String(n)
    .split('')
    .map((d) => {
      return SUP.charAt(+d);
    })
    .join('');
}
function fromSup(t) {
  return t
    .split('')
    .map((c) => {
      return SUP.indexOf(c);
    })
    .join('');
}
function tidy(v) {
  v = v.replace(/\^(\d)/g, (m, d) => {
    return SUP.charAt(+d);
  });
  return v.replace(/x[⁰¹²³⁴⁵⁶⁷⁸⁹]*(?:[*·×]?x[⁰¹²³⁴⁵⁶⁷⁸⁹]*)+/gi, (run) => {
    let n = 0;
    run.replace(/x([⁰¹²³⁴⁵⁶⁷⁸⁹]*)/gi, (m, e) => {
      n += e ? +fromSup(e) : 1;
      return m;
    });
    return `x${n === 1 ? '' : toSup(n)}`;
  });
}
function pretty(raw) {
  return tidy(raw.trim()).replace(/-/g, '−');
}

// ======================================================================
// READING WHAT THE STUDENT TYPED
// parse() turns text such as "x^2 - 3/2x + 4" into coefficients [c0, c1, c2].
// ======================================================================
function parse(raw) {
  let s = tidy(
    raw
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[−–—]/g, '-')
      .replace(/[()]/g, '')
      .replace(/[·×]/g, '*'),
  );
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => {
    return `^${fromSup(m)}`;
  });
  if (!s) return { err: 'empty' };
  const pm = /^([+-]?)x\*\(?([+-]?)(\d+)\)?$/.exec(
    raw.toLowerCase().replace(/\s+/g, '').replace(/[−–—]/g, '-').replace(/[·×]/g, '*'),
  );
  if (pm) {
    const neg = (pm[1] === '-') !== (pm[2] === '-');
    return {
      err: [
        `It's more polite to put the number in front of the variable. Write`,
        ` ${neg ? '−' : ''}${pm[3]}x instead of`,
        ` x*${pm[2] === '-' ? `(−${pm[3]})` : pm[3]} to be a polite mathematician.`,
      ].join(''),
    };
  }
  const pn = /^[+-]?\d+\*x$/.exec(s);
  if (pn)
    return {
      err: `You can leave out the multiplication sign. Write ${pretty(s.replace('*', ''))}.`,
    };
  if (s.indexOf('*') >= 0) return { err: 'star' };
  const amb = /x(\d+)/.exec(s);
  if (amb)
    return {
      err: [
        amb[1] === '2'
          ? 'x2 could mean two things. For x squared, type x^2. For 2 times x, '
          : `For x times ${amb[1]}, `,
        `it's more polite to put the number first: write ${amb[1]}x.`,
      ].join(''),
    };
  s = s.replace(/\+-|-\+/g, '-').replace(/--/g, '+');
  const parts = s.match(/[+-]?[^+-]+/g);
  if (!parts || parts.join('') !== s) return { err: 'read' };
  let c = [0, 0, 0],
    other = false,
    n1 = 0,
    single = null,
    terms = [];
  for (let i = 0; i < parts.length; i++) {
    const m = /^([+-]?)(\d+(?:\.\d+)?)?(?:\/(\d+))?(?:(x)(?:\^(\d+))?)?(?:\/(\d+))?$/.exec(
      parts[i],
    );
    if (!m) return { err: 'read' };
    const hasX = !!m[4],
      pow = hasX ? (m[5] ? +m[5] : 1) : 0,
      den = m[3] || m[6];
    if (
      (m[3] && m[6]) ||
      (m[3] && m[2] === undefined) ||
      (!hasX && m[2] === undefined) ||
      (den && +den === 0)
    )
      return { err: 'read' };
    const coef = nz((m[2] === undefined ? 1 : +m[2]) / (den ? +den : 1)) * (m[1] === '-' ? -1 : 1);
    if (pow > 2) other = true;
    else c[pow] = nz(c[pow] + coef);
    if (pow === 1) n1++;
    single = { pow, coef };
    terms.push(`${pow}:${coef}`);
  }
  return { c, other, n: parts.length, n1, single, norm: s, terms };
}
function readErr(e) {
  if (e.indexOf(' ') > 0) return e;
  if (e === 'empty') return 'Type an answer first.';
  if (e === 'star')
    return 'Multiply it out before you type it. For example, write 7x for x times 7.';
  return "I couldn't read that. Try something like x^2, -3x, or 12.";
}

// ======================================================================
// MULTIPLY MODE: NEW PROBLEMS AND ANSWER CHECKS
// ======================================================================
function newProblem(user, keep) {
  const ka = problem.a,
    kb = problem.b;
  problem = {
    a: rnd(),
    b: rnd(),
    steps: {},
    active: null,
    phase: 'foil',
    picked: [],
    pairTried: [],
    finalTried: [],
    finalMisses: 0,
    msg: null,
  };
  const kind = Math.random();
  if (kind < 0.25) problem.b = problem.a;
  else if (kind < 0.375) problem.b = -problem.a;
  const useFr = options.fractions && session.mode === 'foil';
  if (useFr) {
    problem.a = rfrac(false);
    problem.b = Math.random() < 0.5 ? rint(6) : rfrac(false);
    if (kind < 0.25) problem.b = problem.a;
    else if (kind < 0.375) problem.b = -problem.a;
    if (Math.random() < 0.5) {
      const sw = problem.a;
      problem.a = problem.b;
      problem.b = sw;
    }
  }
  if (options.squares) {
    problem.a = useFr ? rfrac(true) : rint(25);
    problem.b = problem.a;
  }
  if (keep && ka) {
    problem.a = ka;
    problem.b = kb;
  }
  problem.distribute = {
    stage: 'split',
    miss: 0,
    done: { p1: false, p2: false },
    pm: { p1: 0, p2: 0 },
    tried: [],
  };
  focusPiece = null;
  focusBlank = 'd1';
  problem.pred = {
    L: Math.random() < 0.5 ? 'skip' : null,
    X: Math.random() < 0.5 ? 'skip' : null,
    gx: null,
    gy: null,
  };
  makeOptions();
  problem.level = session[session.mode].level;
  problem.fourTried = [];
  problem.fourMisses = 0;
  problem.factoring = { pairs: [], found: false, miss: 0, tried: [], finalMiss: 0 };
  if (session.mode === 'factor') {
    problem.phase = problem.level === 1 ? 'pairs' : 'ffinal';
    problem.pred.L = problem.pred.X = 'skip';
  } else if (problem.level === 2) {
    problem.phase = 'four';
    problem.pred.L = problem.pred.X = 'skip';
  } else if (problem.level === 3) {
    problem.phase = 'final';
    problem.pred.L = problem.pred.X = 'skip';
  } else if (session.method === 'dist') problem.pred.L = 'skip';
  ORDER.forEach((k) => {
    problem.steps[k] = { done: false, tried: [], misses: 0 };
  });
  render(user === true);
}

function checkStep(raw) {
  const k = problem.active,
    st = problem.steps[k],
    d = def(k),
    p = parse(raw);
  if (p.err) {
    problem.msg = { kind: 'bad', text: readErr(p.err) };
    return;
  }
  if (p.n !== 1) {
    problem.msg = {
      kind: 'bad',
      text: 'This box takes just one term: the product of the two highlighted pieces.',
    };
    return;
  }
  const t = p.single;
  if (!p.other && t.pow === d.pow && t.coef === d.coef) {
    st.done = true;
    const left = ORDER.filter((x) => {
      return !problem.steps[x].done;
    });
    if (left.length)
      problem.msg = {
        kind: 'good',
        text:
          session.method === 'box'
            ? 'Correct. Pick another cell.'
            : `Correct. Next, click ${left[0]}.`,
      };
    else {
      problem.phase = 'pick';
      problem.active = null;
      problem.msg = null;
    }
    return;
  }
  if (
    st.tried.some((x) => {
      return x.norm === p.norm;
    })
  ) {
    problem.msg = { kind: 'bad', text: 'You already tried that one.' };
    return;
  }
  st.tried.push({ norm: p.norm, show: pretty(raw) });
  st.misses++;
  problem.missed = true;
  let text;
  if (t.pow === d.pow && t.coef === -d.coef)
    text = 'Right size, wrong sign. Look at the signs of the two pieces you are multiplying.';
  else if (t.coef === d.coef && t.pow !== d.pow)
    text = "The number is right. Check how many x's you are multiplying.";
  else text = 'Not quite. Multiply the two highlighted pieces.';
  problem.msg = { kind: 'bad', text };
}
function kind(k) {
  return k === 'F' ? 'an x² term' : k === 'L' ? 'a plain number' : 'an x term';
}
function pick(k) {
  problem.lastPick = k;
  const i = problem.picked.indexOf(k);
  if (i >= 0) {
    problem.picked.splice(i, 1);
    problem.msg = null;
    return;
  }
  problem.picked.push(k);
  if (problem.picked.length < 2) {
    problem.msg = null;
    return;
  }
  const p = problem.picked.slice().sort((x, y) => {
    return ORDER.indexOf(x) - ORDER.indexOf(y);
  });
  problem.picked = [];
  if (p[0] === 'O' && p[1] === 'I') {
    problem.phase = 'final';
    problem.msg = {
      kind: 'good',
      text:
        nz(problem.a + problem.b) === 0
          ? 'Yes. Those are like terms, and here they add to zero.'
          : 'Yes. Both are a number times x, so they combine.',
    };
    return;
  }
  const A = def(p[0]),
    B = def(p[1]);
  const label = `${signed(A.coef, A.pow)} and ${signed(B.coef, B.pow)}`;
  if (problem.pairTried.indexOf(label) < 0) problem.pairTried.push(label);
  problem.missed = true;
  problem.msg = {
    kind: 'bad',
    text: `${label} can't be combined: one is ${kind(p[0])}, the other is ${kind(p[1])}.`,
  };
}
function checkFinal(raw) {
  const p = parse(raw),
    want = [nz(problem.a * problem.b), nz(problem.a + problem.b), 1];
  if (p.err) {
    problem.msg = { kind: 'bad', text: readErr(p.err) };
    return;
  }
  const eq = !p.other && p.c[0] === want[0] && p.c[1] === want[1] && p.c[2] === want[2];
  if (eq && p.n1 > 1) {
    problem.msg = {
      kind: 'bad',
      text: "That's equal, but the x terms aren't combined yet. Add them into one term.",
    };
    return;
  }
  if (eq) {
    finish();
    return;
  }
  if (
    problem.finalTried.some((x) => {
      return x.norm === p.norm;
    })
  ) {
    problem.msg = { kind: 'bad', text: 'You already tried that one.' };
    return;
  }
  problem.finalTried.push({ norm: p.norm, show: pretty(raw) });
  problem.finalMisses++;
  problem.missed = true;
  problem.lastWrong = p.other ? null : p.c;
  let text = 'Not quite.';
  if (!p.other && p.c[2] === 1 && p.c[0] === want[0])
    text = [
      `The x² and the number are right. Add the two x terms again: ${signed(problem.b, 1)}`,
      ` ${joined(problem.a, 1)}.`,
    ].join('');
  else if (!p.other && p.c[2] === 1 && p.c[1] === want[1])
    text = 'The x² and the x term are right. Check the plain number.';
  problem.msg = { kind: 'bad', text };
}

// ======================================================================
// SMALL HTML BUILDERS SHARED BY EVERY MODE
// ======================================================================
function triedHtml(list) {
  if (!list.length) return '';
  return [
    `<div class="tried"><span>Already tried:</span>`,
    list
      .map((x) => {
        return `<span class="chip">${esc(x.show || x)}</span>`;
      })
      .join(''),
    `</div>`,
  ].join('');
}
function msgHtml(extra) {
  if (!problem.msg && !extra) return '<p class="msg"></p>';
  return [
    `<p class="msg ${problem.msg ? problem.msg.kind : 'info'}">`,
    `<span>${problem.msg ? esc(problem.msg.text) : ''}</span>${extra || ''}</p>`,
  ].join('');
}
function inputHtml(label, brief) {
  return [
    `<form class="ans" data-form="1" autocomplete="off">`,
    `<input id="ans" type="text" aria-label="${label}" autocapitalize="off"`,
    ` autocorrect="off" spellcheck="false"><button type="button" class="btn sq"`,
    ` tabindex="0" data-act="sq" aria-label="Insert squared">x²</button>`,
    `<button type="submit" class="btn primary">Check</button></form>`,
    `<p class="hint">`,
    brief
      ? ''
      : 'For x squared, type <code>x^2</code>, <code>xx</code>, or ' +
        '<code>x*x</code> (each turns into x²), or use the x² button. ',
    `Use <code>-</code> for negatives.`,
    options.fractions && session.mode === 'foil'
      ? ' Type fractions like <code>3/4</code>, and <code>3/4x</code> for three-quarters of x.'
      : '',
    `</p>`,
  ].join('');
}

// ======================================================================
// LEVELS AND FINISHING A PROBLEM
// finish() marks the problem done and moves the level up or down.
// ======================================================================
function finish() {
  problem.phase = 'done';
  problem.msg = null;
  problem.levelNote = '';
  const g = session[session.mode];
  if (problem.missed) {
    g.clean = 0;
    g.rough++;
    if (g.rough >= 2 && g.level > 1) {
      g.level--;
      g.rough = 0;
      problem.levelNote = 'down';
    }
  } else {
    g.rough = 0;
    g.clean++;
    if (g.clean >= 3 && g.level < g.max) {
      g.level++;
      g.clean = 0;
      problem.levelNote = 'up';
    }
  }
}
function statusHtml() {
  const g = session[session.mode];
  const pick =
    session.mode === 'foil' && g.level === 1
      ? [
          `<span class="methods" role="group" aria-label="Method">`,
          [
            ['foil', 'FOIL'],
            ['box', 'Area'],
            ['dist', 'Distribute'],
          ]
            .map((m) => {
              return [
                `<button type="button" class="btn small meth" data-act="method" data-v="${m[0]}"`,
                ` aria-pressed="${session.method === m[0]}">${m[1]}</button>`,
              ].join('');
            })
            .join(''),
          `</span>`,
        ].join('')
      : '';
  return [
    `<p class="level"><span>Level ${g.level} of ${g.max}</span>${pick}`,
    g.level > 1
      ? '<button type="button" class="btn quiet small" data-act="steps">Bring back the steps</button>'
      : '',
    `</p>`,
  ].join('');
}
function levelNoteHtml() {
  if (problem.levelNote === 'up')
    return '<p class="note">Three clean problems in a row. The next one has fewer steps.</p>';
  if (problem.levelNote === 'down')
    return '<p class="note">The next problem brings back more steps.</p>';
  return '';
}
function doneHtml(resultHtml) {
  return [
    `<div class="work"><p class="msg good">`,
    problem.shownFinal ? 'Here is the answer.' : 'Correct.',
    `</p><p class="result" id="result" tabindex="-1">${resultHtml}`,
    `</p>${noteHtml()}${levelNoteHtml()}`,
    problem.pred.gx && problem.pred.gy
      ? [
          `${msgHtml() + graphView(null)}<div class="row">`,
          `<button type="button" class="btn primary" data-act="new">New problem</button></div>`,
        ].join('')
      : predHtml(problem.pred.gx ? 'gy' : 'gx'),
    `</div>`,
  ].join('');
}
function checkFour(raw) {
  const p = parse(raw),
    want = [nz(problem.a * problem.b), nz(problem.a + problem.b), 1];
  if (p.err) {
    problem.msg = { kind: 'bad', text: readErr(p.err) };
    return;
  }
  const eq = !p.other && p.c[0] === want[0] && p.c[1] === want[1] && p.c[2] === want[2];
  if (eq) {
    if (p.n1 <= 1 && p.n <= 3) {
      ORDER.forEach((k) => {
        problem.steps[k].done = true;
      });
      finish();
      return;
    }
    const need = ['2:1', `1:${problem.b}`, `1:${problem.a}`, `0:${nz(problem.a * problem.b)}`]
      .sort()
      .join(' ');
    if (p.terms.slice().sort().join(' ') !== need) {
      problem.msg = {
        kind: 'bad',
        text:
          "That adds up to the right total, but these aren't the four separate products. Write" +
          ' First, Outer, Inner, and Last, one term each.',
      };
      return;
    }
    ORDER.forEach((k) => {
      problem.steps[k].done = true;
    });
    problem.phase = 'final';
    problem.msg = {
      kind: 'good',
      text: 'All four products are right. Now combine the like terms.',
    };
    return;
  }
  if (
    problem.fourTried.some((x) => {
      return x.norm === p.norm;
    })
  ) {
    problem.msg = { kind: 'bad', text: 'You already tried that one.' };
    return;
  }
  problem.fourTried.push({ norm: p.norm, show: pretty(raw) });
  problem.fourMisses++;
  problem.missed = true;
  const text =
    p.other || p.c[2] !== 1
      ? 'Check the First product.'
      : p.c[0] !== want[0]
        ? 'Check the Last product, especially its sign.'
        : 'Check the Outer and Inner products.';
  problem.msg = { kind: 'bad', text: `Not quite. ${text}` };
}

// ======================================================================
// FACTOR MODE
// ======================================================================
function toInt(raw) {
  const t = String(raw).replace(/\s+/g, '').replace(/[−–—]/g, '-');
  return /^[+-]?\d+$/.test(t) ? parseInt(t, 10) : null;
}
function checkPair(mRaw, nRaw) {
  const m = toInt(mRaw),
    n = toInt(nRaw),
    p = nz(problem.a * problem.b),
    factoring = problem.factoring;
  if (m === null || n === null) {
    problem.msg = { kind: 'bad', text: 'Enter two whole numbers, like 3 and -7.' };
    return;
  }
  if (m * n !== p) {
    factoring.miss++;
    problem.missed = true;
    problem.msg = {
      kind: 'bad',
      text: `${fmtn(m)} × ${fmtn(n)} = ${fmtn(m * n)}, not ${fmtn(p)}.`,
    };
    return;
  }
  if (
    factoring.pairs.some((r) => {
      return (r.m === m && r.n === n) || (r.m === n && r.n === m);
    })
  ) {
    problem.msg = { kind: 'bad', text: 'You already listed that pair.' };
    return;
  }
  factoring.pairs.push({ m, n });
  problem.msg = {
    kind: 'good',
    text: `Yes, ${fmtn(m)} × ${fmtn(n)} = ${fmtn(p)}. Now test this pair.`,
  };
}
function checkExpand(raw) {
  const factoring = problem.factoring,
    row = factoring.pairs.filter((r) => {
      return !r.exp;
    })[0];
  if (!row) return;
  const p = parse(raw),
    want = [row.m * row.n, row.m + row.n, 1];
  if (p.err) {
    problem.msg = { kind: 'bad', text: readErr(p.err) };
    return;
  }
  const eq = !p.other && p.c[0] === want[0] && p.c[1] === want[1] && p.c[2] === want[2];
  if (eq && p.n1 > 1) {
    problem.msg = {
      kind: 'bad',
      text: "That's equal, but combine the x terms into one before you compare.",
    };
    return;
  }
  if (!eq) {
    factoring.miss++;
    problem.missed = true;
    let text = 'Not quite. Use FOIL on these two factors.';
    if (!p.other && p.c[2] === 1 && p.c[0] === want[0])
      text = 'The x² and the number are right. Add the Outer and Inner products again.';
    else if (!p.other && p.c[2] === 1 && p.c[1] === want[1])
      text = 'The x² and the x term are right. Check the Last product.';
    problem.msg = { kind: 'bad', text };
    return;
  }
  row.exp = true;
  problem.msg = { kind: 'good', text: 'Yes, that is what this pair gives. Does it match?' };
}
function judge(v) {
  const factoring = problem.factoring,
    s = nz(problem.a + problem.b),
    row = factoring.pairs.filter((r) => {
      return r.exp && !r.judged;
    })[0];
  if (!row) return;
  const match = row.m + row.n === s;
  if ((v === 'yes') !== match) {
    factoring.miss++;
    problem.missed = true;
    problem.msg = { kind: 'bad', text: 'Look again. Compare the x terms.' };
    return;
  }
  row.judged = true;
  row.match = match;
  if (match) {
    factoring.found = true;
    problem.msg = { kind: 'good', text: 'Right, it matches. That is the pair.' };
  } else
    problem.msg = {
      kind: 'info',
      text: [
        `Right, the x term is `,
        row.m + row.n === 0 ? 'missing' : signed(row.m + row.n, 1),
        `, not ${s === 0 ? 'missing' : signed(s, 1)}. Try another pair.`,
      ].join(''),
    };
}
function checkFactored(raw) {
  const t = String(raw)
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[−–—]/g, '-')
    .replace(/²/g, '^2')
    .replace(/[·×*]/g, '');
  let a = problem.a,
    b = problem.b,
    s = nz(a + b),
    p = nz(a * b),
    factoring = problem.factoring,
    m,
    n;
  const two = /^\(x([+-]\d+)\)\(x([+-]\d+)\)$/.exec(t),
    sq = /^\(x([+-]\d+)\)\^2$/.exec(t);
  if (two) {
    m = +two[1];
    n = +two[2];
  } else if (sq) {
    m = n = +sq[1];
  } else {
    problem.msg = { kind: 'bad', text: 'Write it like (x + 2)(x - 5).' };
    return;
  }
  if ((m === a && n === b) || (m === b && n === a)) {
    finish();
    return;
  }
  if (
    factoring.tried.some((x) => {
      return x.norm === t;
    })
  ) {
    problem.msg = { kind: 'bad', text: 'You already tried that one.' };
    return;
  }
  factoring.tried.push({ norm: t, show: pretty(raw) });
  factoring.finalMiss++;
  problem.missed = true;
  problem.lastWrong = [m * n, m + n, 1];
  let text;
  if ((m === -a && n === -b) || (m === -b && n === -a))
    text = 'Close: check the signs. Multiply your answer back out to test it.';
  else if (m * n === p)
    text = `Those multiply to ${fmtn(p)}, but they add to ${fmtn(m + n)}, not ${fmtn(s)}.`;
  else if (m + n === s)
    text = `Those add to ${fmtn(s)}, but they multiply to ${fmtn(m * n)}, not ${fmtn(p)}.`;
  else text = 'Not quite. Multiply your answer back out to check it.';
  problem.msg = { kind: 'bad', text };
}
function factoredHtml() {
  if (problem.a === problem.b) return `(<i>x</i> ${sgn(problem.a)})²`;
  return `(<i>x</i> ${sgn(problem.a)})(<i>x</i> ${sgn(problem.b)})`;
}
function factorHtml() {
  const a = problem.a,
    b = problem.b,
    s = nz(a + b),
    p = nz(a * b),
    factoring = problem.factoring;
  const expr = poly([p, s, 1]).replace(/x/g, '<i>x</i>');
  let h = [
    `<section class="panel"><h2 class="sr-only">Problem</h2>`,
    `<div class="expr-wrap flat">`,
    `<div class="expr" role="img" aria-label="${sayPoly([p, s, 1])}">${expr}</div></div>`,
  ].join('');
  if (problem.phase === 'done')
    return [
      h + doneHtml(`<span class="rp">${expr}</span> <span class="rp">= ${factoredHtml()}</span>`),
      `</section>`,
    ].join('');
  h += '<div class="work">';
  if (problem.level === 1) {
    h += [
      `<p class="prompt">Find two numbers that multiply to `,
      `<b>${fmtn(p)}</b> and add to <b>${fmtn(s)}`,
      `</b>. List pairs that multiply to ${fmtn(p)}, then multiply each pair out to test`,
      ` it.</p>`,
    ].join('');
    const it = function (t) {
      return t.replace(/x/g, '<i>x</i>');
    };
    const fx = function (r) {
      return r.m === r.n ? `(x ${sgn(r.m)})(x ${sgn(r.n)})` : `(x ${sgn(r.m)})(x ${sgn(r.n)})`;
    };
    if (factoring.pairs.length) {
      h += [
        `<table class="pairs"><caption class="sr-only">Pairs you have tested</caption>`,
        `<thead><tr><th scope="col">Pair</th><th scope="col">Multiplied out</th>`,
        `<th scope="col">Match?</th></tr></thead><tbody>`,
        factoring.pairs
          .map((r) => {
            return [
              `<tr${r.match ? ' class="win"' : ''}><td>${fmtn(r.m)} and ${fmtn(r.n)}</td>`,
              `<td>`,
              r.exp ? it(poly([r.m * r.n, r.m + r.n, 1])) : '…',
              `</td><td>${r.judged ? (r.match ? 'Yes ✓' : 'No') : '…'}</td></tr>`,
            ].join('');
          })
          .join(''),
        `</tbody></table>`,
      ].join('');
    }
    const cur = factoring.pairs.filter((r) => {
        return !r.judged;
      })[0],
      pending = !!cur;
    if (cur && !cur.exp) {
      h += [
        `<p class="prompt">Multiply out <span class="m">${it(fx(cur))}</span> to test this`,
        ` pair.</p><form class="ans" data-form="expand" autocomplete="off">`,
        `<input id="fs" type="text" aria-label="${fx(cur)} multiplied out"`,
        ` autocapitalize="off" autocorrect="off" spellcheck="false">`,
        `<button type="button" class="btn sq" tabindex="0" data-act="sq" aria-label="Insert`,
        ` squared">x²</button><button type="submit" class="btn primary">Check</button></form>`,
      ].join('');
    } else if (cur) {
      h += [
        `<p class="q">Does <span class="m">${it(poly([cur.m * cur.n, cur.m + cur.n, 1]))}`,
        `</span> match <span class="m">${expr}</span>?</p>`,
        `<div class="opts" role="group" aria-label="Does it match?">`,
        `<button type="button" class="btn opt" data-act="judge" data-v="yes">Yes, it matches`,
        `</button><button type="button" class="btn opt" data-act="judge" data-v="no">No, try`,
        ` another pair</button></div>`,
      ].join('');
    }
    if (!factoring.found && !pending) {
      h += [
        `<form class="ans" data-form="pair" autocomplete="off">`,
        `<input id="fm" class="num" type="text" aria-label="First number">`,
        `<span class="m" aria-hidden="true">×</span><input id="fn" class="num" type="text"`,
        ` aria-label="Second number"><button type="submit" class="btn primary">Add pair`,
        `</button></form><p class="hint">Use <code>-</code> for negatives, and remember to`,
        ` try both signs.</p>`,
      ].join('');
    }
  }
  if (problem.level === 2 || factoring.found) {
    h += [
      `<p class="prompt"`,
      factoring.found ? ' style="margin-top:0.75rem"' : '',
      `>`,
      factoring.found ? 'Now write the factored form.' : 'Factor this expression.',
      `</p><form class="ans" data-form="factored" autocomplete="off">`,
      `<input id="ans" type="text" aria-label="Factored form" autocapitalize="off"`,
      ` autocorrect="off" spellcheck="false"><button type="submit" class="btn`,
      ` primary">Check</button></form><p class="hint">Write it like `,
      `<code>(x + 2)(x - 5)</code>.</p>`,
    ].join('');
  }
  let more = '';
  if (problem.level === 1 && !factoring.found && factoring.miss >= 3)
    more = '<button type="button" class="btn quiet" data-act="showpair">Show me the pair</button>';
  if ((problem.level === 2 || factoring.found) && factoring.finalMiss >= 2)
    more = '<button type="button" class="btn quiet" data-act="showfactored">Show me</button>';
  h +=
    msgHtml(more) +
    triedHtml(factoring.tried) +
    (problem.lastWrong ? graphView(problem.lastWrong) : '');
  return `${h}</div></section>`;
}

// ======================================================================
// SPOKEN LABELS, PREDICTION QUESTIONS, AND SPECIAL-CASE NOTES
// ======================================================================
function sayNum(n) {
  return (n < 0 ? 'minus ' : 'plus ') + sayAbs(n);
}
function sayFactors() {
  return `the quantity x ${sayNum(problem.a)}, times the quantity x ${sayNum(problem.b)}`;
}
function sayPoly(c) {
  let out = '';
  for (let p = 2; p >= 0; p--) {
    if (c[p] === 0) continue;
    const m = Math.abs(c[p]),
      body = p === 0 ? sayAbs(m) : (m === 1 ? '' : `${sayAbs(m)} `) + (p === 2 ? 'x squared' : 'x');
    out += out ? (c[p] < 0 ? ' minus ' : ' plus ') + body : (c[p] < 0 ? 'minus ' : '') + body;
  }
  return out || '0';
}
function sgn(n) {
  return (n < 0 ? '− ' : '+ ') + fmtAbs(n);
}
function signWord(n) {
  return n < 0 ? 'negative' : 'positive';
}
function rootsLabel(arr) {
  const u = arr.slice().sort((x, y) => {
    return x - y;
  });
  if (u[0] === u[1]) return `x = ${fmtn(u[0])} only`;
  return `x = ${fmtn(u[0])} and x = ${fmtn(u[1])}`;
}
function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1)),
      t = list[i];
    list[i] = list[j];
    list[j] = t;
  }
  return list;
}
function makeOptions() {
  const a = problem.a,
    b = problem.b,
    s = nz(a + b),
    p = nz(a * b);
  const right = rootsLabel([-a, -b]),
    seen = {},
    xs = [{ label: right, ok: true }];
  seen[right] = 1;
  [
    [a, b],
    [p, p],
    [s, s],
    [-p, -p],
    [-s, -s],
    [p + 1, p + 1],
  ].forEach((c) => {
    const k = rootsLabel(c);
    if (!seen[k] && xs.length < 3) {
      seen[k] = 1;
      xs.push({ label: k, ok: false, vals: c });
    }
  });
  const ys = [{ label: `y = ${fmtn(p)}`, ok: true }],
    seenY = {};
  seenY[p] = 1;
  [s, -p, a, b, -s, p + 1].forEach((c) => {
    if (!seenY[c] && ys.length < 3) {
      seenY[c] = 1;
      ys.push({ label: `y = ${fmtn(c)}`, ok: false, val: c });
    }
  });
  problem.optsX = shuffle(xs);
  problem.optsY = shuffle(ys);
}
function optBtns(q, list) {
  return [
    `<div class="opts" role="group" aria-label="Your prediction">`,
    list
      .map((o, i) => {
        return [
          `<button type="button" class="btn opt" data-act="pred" data-q="${q}"`,
          ` data-v="${o.v != null ? o.v : i}"${o.tried ? ' disabled' : ''}>${o.label}</button>`,
        ].join('');
      })
      .join(''),
    `</div>`,
  ].join('');
}
function predHtml(q) {
  if (q === 'L')
    return [
      `<p class="q"><b>Before you multiply:</b> will `,
      session.method === 'foil' ? 'the Last term' : 'this product',
      ` be positive or negative?</p>`,
      optBtns('L', [
        { v: 'pos', label: 'Positive' },
        { v: 'neg', label: 'Negative' },
      ]),
    ].join('');
  if (q === 'X')
    return [
      `<p class="q"><b>Before you simplify:</b> will the x term be positive, negative, or`,
      ` zero?</p>`,
      optBtns('X', [
        { v: 'pos', label: 'Positive' },
        { v: 'neg', label: 'Negative' },
        { v: 'zero', label: 'Zero' },
      ]),
    ].join('');
  const isX = q === 'gx';
  return [
    `${msgHtml()}<p class="q"><b>Before you see the graph:</b> where will the curve cross`,
    ` the ${isX ? 'x' : 'y'}-axis?</p>`,
    optBtns(q, isX ? problem.optsX : problem.optsY),
    `<p class="skip"><button type="button" class="btn quiet" data-act="pred"`,
    ` data-q="skip">Skip to the graph</button></p>`,
  ].join('');
}
function predict(q, v) {
  let a = problem.a,
    b = problem.b,
    s = nz(a + b),
    p = nz(a * b),
    ok,
    right;
  if (q === 'skip') {
    problem.pred.gx = problem.pred.gy = 'done';
    problem.msg = null;
    return;
  }
  if (q === 'L') {
    right = p > 0 ? 'pos' : 'neg';
    ok = v === right;
    problem.pred.L = 'done';
    problem.msg = {
      kind: ok ? 'good' : 'bad',
      text: [
        `${ok ? 'Yes. ' : 'Not quite. '}A ${signWord(a)} times a ${signWord(b)} is`,
        ` ${signWord(p)}. Now multiply.`,
      ].join(''),
    };
    return;
  }
  if (q === 'X') {
    right = s > 0 ? 'pos' : s < 0 ? 'neg' : 'zero';
    ok = v === right;
    problem.pred.X = 'done';
    problem.msg = {
      kind: ok ? 'good' : 'bad',
      text: ok
        ? 'Good prediction. Now find the two terms that combine.'
        : [
            `Not quite: the x term will be ${s === 0 ? 'zero' : signWord(s)}. Watch for why as`,
            ` you combine.`,
          ].join(''),
    };
    return;
  }
  const list = q === 'gx' ? problem.optsX : problem.optsY;
  const o = list[+v];
  if (!o) return;
  ok = !!o.ok;
  if (!ok && q === 'gx') {
    const bad = o.vals.filter((x) => {
        return x !== -a && x !== -b;
      })[0],
      u = nz(bad + a),
      w = nz(bad + b);
    o.tried = true;
    if (bad === undefined) {
      problem.msg = {
        kind: 'bad',
        text: [
          `Not quite. x = ${fmtn(o.vals[0])} does make it 0, but so does another value of x.`,
          ` Find both and try again.`,
        ].join(''),
      };
      return;
    }
    problem.msg = {
      kind: 'bad',
      text: [
        `Not quite. Try x = ${fmtn(bad)}: (${fmtn(bad)} ${sgn(a)})(${fmtn(bad)} ${sgn(b)}) =`,
        ` (${fmtn(u)})(${fmtn(w)}) = ${fmtn(nz(u * w))}, which is not 0. The curve crosses`,
        ` the x-axis only where y = 0. Try again.`,
      ].join(''),
    };
    return;
  }
  if (!ok) {
    o.tried = true;
    const plug = [
      `0²`,
      s ? ` ${s < 0 ? '− ' : '+ '}${Math.abs(s) === 1 ? '' : `${fmtAbs(s)} · `}0` : '',
      ` ${sgn(p)}`,
    ].join('');
    problem.msg = {
      kind: 'bad',
      text: [
        `Not quite. On the y-axis, x = 0. Putting x = 0 into ${poly([p, s, 1])} gives`,
        ` ${plug}, which is not ${fmtn(o.val)}. Work it out and try again.`,
      ].join(''),
    };
    return;
  }
  if (q === 'gx') {
    problem.pred.gx = 'done';
    problem.msg = {
      kind: ok ? 'good' : 'bad',
      text: [
        `${ok ? 'Yes. ' : 'Not quite. '}The curve crosses the x-axis where y = 0. That`,
        ` happens when `,
        a === b ? `x ${sgn(a)} = 0` : `x ${sgn(a)} = 0 or x ${sgn(b)} = 0`,
        `, so at ${rootsLabel([-a, -b])}.`,
      ].join(''),
    };
  } else {
    problem.pred.gy = 'done';
    problem.msg = {
      kind: ok ? 'good' : 'bad',
      text: [
        `${ok ? 'Yes. ' : 'Not quite. '}The curve crosses the y-axis where x = 0. Putting x =`,
        ` 0 into ${poly([p, s, 1])} leaves the last term, ${fmtn(p)}.`,
      ].join(''),
    };
  }
}
function noteHtml() {
  const a = problem.a,
    b = problem.b;
  if (a === b)
    return [
      `<p class="note"><b>Notice:</b> both factors are the same, so this is `,
      `<span class="m">(<i>x</i> ${sgn(a)})²</span>. The x term is twice ${fac(a)}, and the`,
      ` last term is ${fac(a)} squared. Spotting this pattern is the key to completing the`,
      ` square.</p>`,
    ].join('');
  if (a === -b && session.mode === 'factor')
    return (
      '<p class="note"><b>Notice:</b> there is no x term, so the two numbers have to cancel' +
      ' when added. An expression like <span class="m">' +
      '<i>x</i>² − <i>n</i>²</span> always factors as ' +
      '<span class="m">(<i>x</i> + <i>n</i>)(<i>x</i> − ' +
      '<i>n</i>)</span>.</p>'
    );
  if (a === -b)
    return (
      '<p class="note"><b>Notice:</b> the Outer and Inner terms cancelled, so there is no x' +
      ' term. This always happens for <span class="m">(' +
      '<i>x</i> + <i>n</i>)(<i>x</i> − <i>n</i>)</span>.</p>'
    );
  return '';
}

// ======================================================================
// AREA METHOD
// ======================================================================
function boxHtml(act, d) {
  const picking = problem.phase === 'pick' && problem.pred.X;
  function th(id, html) {
    return [
      `<th scope="${id === 'x2' || id === 'b' ? 'col' : 'row'}"`,
      d && d.t.indexOf(id) >= 0 ? ' class="hl"' : '',
      `>${html}</th>`,
    ].join('');
  }
  function td(k) {
    const st = problem.steps[k],
      dk = def(k),
      val = st.done ? signed(dk.coef, dk.pow) : '';
    const like =
        (problem.phase === 'final' || problem.phase === 'done') && (k === 'O' || k === 'I'),
      on = problem.picked.indexOf(k) >= 0;
    const cls =
      (act === k ? 'on ' : '') +
      (st.done ? 'filled ' : '') +
      (like ? 'like ' : '') +
      (on ? 'picked' : '');
    const inner = `<span>${val.replace(/x/g, '<i>x</i>')}</span>`,
      label = `${dk.l} times ${dk.r}${val ? `, ${val}` : ', empty'}`;
    const open = `<td data-step="${k}" class="${cls}">`;
    if (problem.phase === 'foil')
      return [
        `${open}<button type="button" class="cell" data-act="step" data-k="${k}"`,
        ` aria-pressed="${act === k}" aria-label="${label}">${inner}</button></td>`,
      ].join('');
    if (picking)
      return [
        `${open}<button type="button" class="cell" data-act="pick" data-k="${k}"`,
        ` aria-pressed="${on}" aria-label="${label}">${inner}</button></td>`,
      ].join('');
    return `${open + inner}</td>`;
  }
  return [
    `<table class="box"><caption class="sr-only">Box model: each cell is the row label`,
    ` times the column label</caption><tr><td class="corner" aria-hidden="true">×`,
    `</td>${th('x2', '<i>x</i>')}${th('b', sgn(problem.b))}</tr>`,
    `<tr>${th('x1', '<i>x</i>')}${td('F')}${td('O')}</tr>`,
    `<tr>${th('a', sgn(problem.a))}${td('I')}${td('L')}</tr></table>`,
  ].join('');
}

// ======================================================================
// DISTRIBUTE METHOD
// Stage 'split' fills the two blanks; stage 'pieces' distributes each piece.
// ======================================================================
function blk() {
  return `<span class="cA">(<i>x</i> ${sgn(problem.a)})</span>`;
}
function distExprHtml() {
  const on = problem.phase === 'foil';
  return [
    `<div class="expr-wrap" id="wrap"><svg id="arc" aria-hidden="true">`,
    `<path id="arcp"/><path id="arcd" class="dots"/></svg>`,
    `<div class="expr" role="img" aria-label="${sayFactors()}">(`,
    `<span class="t${on ? ' cA' : ''}" data-t="blk">`,
    `<i>x</i> ${sgn(problem.a)}</span>)(<span class="t${on ? ' cB' : ''}" data-t="x2">`,
    `<i>x</i></span><span class="t${on ? ' cC' : ''}" data-t="b">${sgn(problem.b)}`,
    `</span>)</div></div>`,
  ].join('');
}
function distWorkHtml() {
  let a = problem.a,
    b = problem.b,
    distribute = problem.distribute,
    h = '<div class="work steps">';
  const it = function (t) {
    return t.replace(/x/g, '<i>x</i>');
  };
  if (distribute.stage === 'split') {
    h += [
      `<p class="prompt">Multiply <span class="m">${blk()}</span> by each term of the other`,
      ` factor. What goes in the blanks?</p><form class="ans pieces split"`,
      ` data-form="split" autocomplete="off"><span class="m pjoin">=</span>`,
      `<div class="ptop m"><input id="d1" class="num inB" type="text" aria-label="First`,
      ` blank: what multiplies the quantity x ${sayNum(a)}" autocapitalize="off"`,
      ` autocorrect="off" spellcheck="false">${blk()}</div>`,
      `<span class="m pjoin">+</span><div class="ptop m">`,
      `<input id="d2" class="num inC" type="text" aria-label="Second blank: what multiplies`,
      ` the quantity x ${sayNum(a)}" autocapitalize="off" autocorrect="off"`,
      ` spellcheck="false">${blk()}</div><div class="pchk wide">`,
      `<button type="submit" class="btn primary">Check</button></div></form>`,
      `<p class="hint">Use <code>-</code> for negatives.</p>`,
      msgHtml(
        distribute.miss >= 2
          ? '<button type="button" class="btn quiet" data-act="showsplit">Show me</button>'
          : '',
      ),
    ].join('');
    return `${h}</div>`;
  }
  function top(which) {
    const mult =
      which === 'p1'
        ? '<span class="t cB" data-pt="p1m"><i>x</i></span>'
        : `<span class="t cC" data-pt="p2m">${b < 0 ? '− ' : ''}${fmtAbs(b)}</span>`;
    return [
      `<div class="ptop m">${mult}<span class="cA">(</span>`,
      `<span class="t cA" data-pt="${which}i1"><i>x</i></span>`,
      `<span class="t cA" data-pt="${which}i2">${sgn(a)}</span>`,
      `<span class="cA">)</span></div>`,
    ].join('');
  }
  function locked(which) {
    return which === 'p2' && !distribute.done.p1;
  }
  function bottom(which) {
    const first = which === 'p1',
      col = first ? 'inB' : 'inC';
    if (distribute.done[which])
      return [
        `<div class="pbot"><span class="pans m ${col}">`,
        it(first ? poly([0, a, 1]) : poly([nz(a * b), b, 0])),
        `</span></div>`,
      ].join('');
    return [
      `<div class="pbot"><form class="ans pform" id="${first ? 'pf1' : 'pf2'}"`,
      ` data-form="piece" data-p="${which}" autocomplete="off">`,
      `<input id="${first ? 'a1' : 'a2'}" class="${col}"`,
      ` type="text"${locked(which) ? ' disabled' : ''} aria-label="${first ? 'x' : fmtn(b)}`,
      ` times (x ${sgn(a)})" autocapitalize="off" autocorrect="off" spellcheck="false">`,
      `</form></div>`,
    ].join('');
  }
  function check(which) {
    if (distribute.done[which]) return '<span></span>';
    return [
      `<div class="pchk"><button type="submit" form="${which === 'p1' ? 'pf1' : 'pf2'}"`,
      ` class="btn primary" aria-label="Check ${which === 'p1' ? 'x' : fmtn(b)} times the`,
      ` quantity x ${sayNum(a)}"${locked(which) ? ' disabled' : ''}>Check</button></div>`,
    ].join('');
  }
  const joinTop = b > 0 ? '+' : '';
  h += [
    `<p class="prompt">Distribute each piece.</p><div class="pieces" id="pieces">`,
    `<svg id="parc" aria-hidden="true"><path id="parcp"/>`,
    `<path id="parcd" class="dots"/></svg><span class="m pjoin">=</span>${top('p1')}`,
    `<span class="m pjoin">${joinTop}</span>${top('p2')}`,
    `<span></span><div class="parrow" aria-hidden="true">↓</div>`,
    `<span></span><div class="parrow" aria-hidden="true">↓</div>`,
    `<span class="m pjoin">=</span>${bottom('p1')}<span class="m pjoin">${joinTop}`,
    `</span>${bottom('p2')}<span></span>${check('p1')}`,
    `<span></span>${check('p2')}</div><p class="hint">`,
    `<button type="button" class="btn sq small" tabindex="0" data-act="sq"`,
    ` aria-label="Insert squared">x²</button> For x squared, type `,
    `<code>x^2</code> or use the button. Use <code>-</code> for negatives.</p>`,
  ].join('');
  const stuck =
    !distribute.done.p1 && distribute.pm.p1 >= 2
      ? 'p1'
      : !distribute.done.p2 && distribute.pm.p2 >= 2
        ? 'p2'
        : '';
  h +=
    msgHtml(
      stuck
        ? [
            `<button type="button" class="btn quiet" data-act="showpiece" data-p="${stuck}">Show`,
            ` me</button>`,
          ].join('')
        : '',
    ) + triedHtml(distribute.tried);
  return `${h}</div>`;
}
function checkSplit(v1, v2) {
  const distribute = problem.distribute,
    b = problem.b,
    norm = function (v) {
      return String(v).toLowerCase().replace(/\s+/g, '').replace(/[−–—]/g, '-');
    };
  const t1 = norm(v1),
    t2 = norm(v2),
    isX = function (t) {
      return t === 'x' || t === '1x' || t === '+x';
    };
  if (!t1 || !t2) {
    problem.msg = { kind: 'bad', text: 'Fill in both blanks.' };
    return;
  }
  if ((isX(t1) && toNum(t2) === b) || (isX(t2) && toNum(t1) === b)) {
    distribute.stage = 'pieces';
    distribute.tried = [];
    problem.msg = {
      kind: 'good',
      text: `Yes. The factor (x ${sgn(problem.a)}) multiplies each of the terms.`,
    };
    return;
  }
  distribute.miss++;
  problem.missed = true;
  const n = isX(t1) ? toNum(t2) : isX(t2) ? toNum(t1) : null;
  problem.msg = {
    kind: 'bad',
    text:
      n !== null && n === -b
        ? 'Close. Keep the sign with the number.'
        : `Not quite. The other factor is (x ${sgn(b)}). Its two terms go in the blanks.`,
  };
}
function completePiece(which) {
  const distribute = problem.distribute;
  distribute.done[which] = true;
  if (which === 'p1') {
    problem.steps.F.done = true;
    problem.steps.I.done = true;
  } else {
    problem.steps.O.done = true;
    problem.steps.L.done = true;
  }
  if (distribute.done.p1 && distribute.done.p2) {
    problem.phase = 'pick';
    problem.msg = null;
    return true;
  }
  return false;
}
function checkPiece(raw, which) {
  const distribute = problem.distribute,
    a = problem.a,
    b = problem.b,
    first = which === 'p1',
    p = parse(raw);
  if (distribute.done[which] || (which === 'p2' && !distribute.done.p1)) return;
  if (p.err) {
    problem.msg = { kind: 'bad', text: readErr(p.err) };
    return;
  }
  const want = first ? [0, a, 1] : [nz(a * b), b, 0];
  if (!p.other && p.c[0] === want[0] && p.c[1] === want[1] && p.c[2] === want[2]) {
    if (!completePiece(which)) problem.msg = { kind: 'good', text: 'Yes. Now the other piece.' };
    return;
  }
  const key = `${which}:${p.norm}`;
  if (
    distribute.tried.some((x) => {
      return x.norm === key;
    })
  ) {
    problem.msg = { kind: 'bad', text: 'You already tried that one.' };
    return;
  }
  distribute.tried.push({ norm: key, show: pretty(raw) });
  distribute.pm[which]++;
  problem.missed = true;
  const m = first ? 'x' : fmtn(b),
    sizes =
      !p.other &&
      Math.abs(p.c[0]) === Math.abs(want[0]) &&
      Math.abs(p.c[1]) === Math.abs(want[1]) &&
      Math.abs(p.c[2]) === Math.abs(want[2]);
  problem.msg = {
    kind: 'bad',
    text: sizes
      ? first
        ? `Right sizes. Check the sign of x · ${fac(a)}.`
        : `Right sizes. Check the signs: you are multiplying by ${m}.`
      : [
          `Not quite. Multiply ${m} by each term inside the parentheses: ${m} · x, then ${m} ·`,
          ` ${fac(a)}.`,
        ].join(''),
  };
}
function drawPieceArcs() {
  const box = document.getElementById('pieces'),
    path = document.getElementById('parcp'),
    dots = document.getElementById('parcd');
  if (!box || !path) return;
  const distribute = problem.distribute,
    which =
      distribute.stage !== 'pieces'
        ? null
        : !distribute.done.p1
          ? 'p1'
          : !distribute.done.p2
            ? 'p2'
            : null;
  Array.prototype.forEach.call(box.querySelectorAll('[data-pt]'), (el) => {
    el.classList.remove('ol');
  });
  if (!which) {
    path.setAttribute('d', '');
    if (dots) dots.setAttribute('d', '');
    return;
  }
  const r = box.getBoundingClientRect(),
    get = function (n) {
      return box.querySelector(`[data-pt="${which}${n}"]`);
    };
  let mEl = get('m'),
    dd = '',
    pts = [];
  if (!mEl) return;
  mEl.classList.add('ol');
  const m = mEl.getBoundingClientRect(),
    ax = m.left + m.width / 2 - r.left,
    y0 = m.top - 1 - r.top;
  pts.push([ax, y0]);
  ['i1', 'i2'].forEach((n, i) => {
    const el = get(n);
    if (!el) return;
    el.classList.add('ol');
    const t = el.getBoundingClientRect(),
      bx = t.left + t.width / 2 - r.left;
    dd += [
      `M${ax.toFixed(1)} ${y0.toFixed(1)} Q${((ax + bx) / 2).toFixed(1)}`,
      ` ${(y0 - m.height * (0.8 + 0.45 * i)).toFixed(1)} ${bx.toFixed(1)} ${y0.toFixed(1)}`,
    ].join('');
    pts.push([bx, y0]);
  });
  const cls = which === 'p1' ? 'sB' : 'sC';
  path.setAttribute('d', dd);
  path.setAttribute('class', cls);
  if (dots) {
    dots.setAttribute('d', dotPath(pts));
    dots.setAttribute('class', `dots ${cls}`);
  }
}

// ======================================================================
// RENDERING
// render() builds the whole work area as one HTML string, then sets focus.
// ======================================================================
function announce() {
  const live = document.getElementById('live');
  if (!live) return;
  let t = problem.msg
    ? problem.msg.text
    : problem.phase === 'pick' && !problem.pred.X
      ? 'All four terms are filled in. First, a prediction.'
      : problem.phase === 'pick' && !problem.lastPick
        ? 'All four terms are filled in. Now simplify: choose the two terms that can be combined.'
        : problem.phase === 'done'
          ? (problem.shownFinal ? 'Here is the answer.' : 'Correct.') +
            (problem.levelNote === 'up'
              ? ' Three clean problems in a row. The next one has fewer steps.'
              : problem.levelNote === 'down'
                ? ' The next problem brings back more steps.'
                : '')
          : '';
  live.textContent = '';
  if (t) {
    t = t.replace(/(\d+)\/(\d+)/g, '$1 over $2');
    setTimeout(() => {
      live.textContent = t;
    }, 60);
  }
}
function render(user) {
  if (calc) {
    try {
      calc.destroy();
    } catch (err) {}
    calc = null;
  }
  const a = problem.a,
    b = problem.b,
    act = problem.active,
    d = act ? def(act) : null;
  const M = session.mode === 'foil' && problem.level === 1 ? session.method : 'none',
    ord = M === 'dist' ? ['F', 'I', 'O', 'L'] : ORDER;
  function term(id, html) {
    return [
      `<span class="t${d && d.t.indexOf(id) >= 0 ? ' hl' : ''}" data-t="${id}">${html}`,
      `</span>`,
    ].join('');
  }
  function sn(n) {
    return (n < 0 ? '− ' : '+ ') + fmtAbs(n);
  }
  let h;
  if (session.mode === 'factor') h = statusHtml() + factorHtml();
  else {
    h = [
      `${statusHtml()}<section`,
      ` class="panel${M === 'dist' ? ' dist' : ''}"${act ? ` data-step="${act}"` : ''}>`,
      `<h2 class="sr-only">Problem</h2>`,
    ].join('');
    if (M === 'dist') h += distExprHtml();
    else
      h += [
        `<div class="expr-wrap${M === 'foil' ? '' : ' flat'}" id="wrap">`,
        `<svg id="arc" aria-hidden="true"><path id="arcp"/>`,
        `<path id="arcd" class="dots"/></svg>`,
        `<div class="expr" role="img"`,
        ` aria-label="${sayFactors()}">(${term('x1', '<i>x</i>')}${term('a', sn(a))})(`,
        `${term('x2', '<i>x</i>')}${term('b', sn(b))})</div></div>`,
      ].join('');
    if (M === 'box') h += boxHtml(act, d);
    if (M === 'foil')
      h += [
        `<div class="letters" role="group" aria-label="FOIL steps">`,
        ORDER.map((k) => {
          const st = problem.steps[k];
          return [
            `<button type="button"`,
            ` class="letter${act === k ? ' active' : ''}${st.done ? ' done' : ''}"`,
            ` data-step="${k}" data-act="step" data-k="${k}" aria-pressed="${act === k}"`,
            ` aria-label="${k},`,
            ` ${NAMES[k]}${st.done ? ', done' : ''}"${problem.phase !== 'foil' ? ' disabled' : ''}`,
            `><b>${k}</b><span>${NAMES[k]}</span></button>`,
          ].join('');
        }).join(''),
        `</div>`,
      ].join('');
    if (problem.phase === 'foil' && M === 'dist') h += distWorkHtml();
    else if (problem.phase === 'foil') {
      h += '<div class="work steps">';
      if (!act) {
        const any = ORDER.some((k) => {
          return problem.steps[k].done;
        });
        h += [
          `<p class="prompt">`,
          M === 'box'
            ? any
              ? 'Pick another cell.'
              : 'Tap a cell in the box, then multiply its row label by its column label.'
            : any
              ? 'Pick the next letter.'
              : 'Choose <b>F</b> to multiply the First terms. <span class="kb">On a keyboard, use the' +
                ' arrow keys to move between letters and press Enter.</span>',
          `</p>`,
        ].join('');
      } else {
        const st = problem.steps[act];
        const q = [
          M === 'box' ? '' : `<strong>${NAMES[act]}:</strong> `,
          `<span class="m">${d.l === 'x' ? '<i>x</i>' : d.l} ·`,
          ` ${d.r === 'x' ? '<i>x</i>' : d.r} =</span>`,
        ].join('');
        if (st.done)
          h += [
            `<p class="prompt">${q} <span class="m">${signed(d.coef, d.pow)}</span>`,
            `</p>${msgHtml()}`,
          ].join('');
        else if (act === 'L' && !problem.pred.L)
          h += `<p class="prompt">${q.replace(' =</span>', '</span>')}</p>${predHtml('L')}`;
        else {
          h += `<p class="prompt">${q}</p>${inputHtml(`${NAMES[act]} terms multiplied`, act !== 'F')}`;
          h += msgHtml(
            st.misses >= 2
              ? '<button type="button" class="btn quiet" data-act="show">Show me</button>'
              : '',
          );
          h += triedHtml(st.tried);
        }
      }
      h += '</div>';
    }
    if (problem.phase === 'four') {
      h += [
        `<div class="work"><p class="prompt">Write the product as four separate terms. You'll`,
        ` combine them in the next step.</p>${inputHtml('All four products')}`,
        msgHtml(
          problem.fourMisses >= 2
            ? '<button type="button" class="btn quiet" data-act="showfour">Show me</button>'
            : '',
        ),
        `${triedHtml(problem.fourTried)}</div>`,
      ].join('');
    }
    h += '</section>';

    if (problem.phase !== 'foil' && problem.phase !== 'four') {
      h += [
        `<section class="panel"><h2>`,
        problem.level === 3 ? 'Your answer' : M === 'box' ? 'Simplify' : 'Your four terms',
        `</h2><div class="terms${M === 'dist' ? ' plain' : ''}"`,
        problem.level === 3 || M === 'box' ? ' hidden' : '',
        ` role="group" aria-label="Your four terms">`,
        ord
          .map((k, i) => {
            const st = problem.steps[k],
              dk = def(k),
              v = st.done ? (i === 0 ? signed(dk.coef, dk.pow) : joined(dk.coef, dk.pow)) : '';
            const cls = `slot${st.done ? ' filled' : ''}`;
            if (problem.phase === 'pick' && problem.pred.X)
              return [
                `<button type="button" class="${cls}`,
                problem.picked.indexOf(k) >= 0 ? ' picked' : '',
                `" data-step="${k}" data-act="pick" data-k="${k}"`,
                ` aria-pressed="${problem.picked.indexOf(k) >= 0}">`,
                `<small>${k}</small><span class="v">${v}</span></button>`,
              ].join('');
            const like =
              (problem.phase === 'final' || problem.phase === 'done') && (k === 'O' || k === 'I');
            return [
              `<div class="${cls}${like ? ' like' : ''}" data-step="${k}">`,
              `<small>${k}</small><span class="v">${v}</span></div>`,
            ].join('');
          })
          .join(''),
        `</div>`,
      ].join('');
      if (problem.phase === 'pick' && !problem.pred.X) {
        h += `<div class="work">${predHtml('X')}</div>`;
      } else if (problem.phase === 'pick') {
        h += [
          `<div class="work"><p class="prompt"><b>Simplify.</b> `,
          M === 'box'
            ? 'Tap the two cells in the box that can be combined.'
            : 'Click the two terms that can be combined. <span class="kb">On a keyboard, arrow keys' +
              ' move between terms and Enter selects.</span>',
          `</p>${msgHtml()}${triedHtml(problem.pairTried)}</div>`,
        ].join('');
      } else if (problem.phase === 'final') {
        h += [
          `<div class="work">${problem.finalTried.length ? '' : msgHtml()}`,
          `<p class="prompt" style="margin-top:0.75rem">`,
          problem.level === 3
            ? 'Multiply and simplify. Write the final answer.'
            : 'Now write the whole simplified expression.',
          `</p>${inputHtml('Simplified expression')}`,
        ].join('');
        if (problem.finalTried.length)
          h += msgHtml(
            problem.finalMisses >= 2
              ? '<button type="button" class="btn quiet" data-act="showfinal">Show me</button>'
              : '',
          );
        h += [
          triedHtml(problem.finalTried) + (problem.lastWrong ? graphView(problem.lastWrong) : ''),
          `</div>`,
        ].join('');
      } else if (problem.phase === 'done') {
        h += [
          `<div class="work"><p class="msg good">`,
          problem.shownFinal ? 'Here is the simplified form.' : 'Correct.',
          `</p><p class="result" id="result" tabindex="-1">`,
          `<span class="rp">(<i>x</i> ${sn(a)})(<i>x</i> ${sn(b)})</span> `,
          `<span class="rp">= `,
          poly([nz(a * b), nz(a + b), 1]).replace(/x/g, '<i>x</i>'),
          `</span></p>${noteHtml()}${levelNoteHtml()}`,
          problem.pred.gx && problem.pred.gy
            ? [
                `${msgHtml() + graphView(null)}<div class="row">`,
                `<button type="button" class="btn primary" data-act="new">New problem</button></div>`,
              ].join('')
            : predHtml(problem.pred.gx ? 'gy' : 'gx'),
          `</div>`,
        ].join('');
      }
      h += '</section>';
    }
  }
  if (problem.phase !== 'done')
    h +=
      '<p class="skiprow"><button type="button" class="btn quiet small" data-act="new">Skip' +
      ' to a new problem</button></p>';
  h = h.replace(
    /(<svg[\s\S]*?<\/svg>)|(<code>[\s\S]*?<\/code>)|(<[^>]*>)|(\d+)\/(\d+)/g,
    (all, svg, code, tag, n, d) => {
      if (svg || code) return svg || code;
      if (tag)
        return tag.replace(/aria-label="[^"]*"/g, (lab) => {
          return lab.replace(/(\d+)\/(\d+)/g, '$1 over $2');
        });
      return [
        `<span class="fr" role="img" aria-label="${n} over ${d}">`,
        `<span aria-hidden="true">${n}</span><span aria-hidden="true">${d}</span></span>`,
      ].join('');
    },
  );
  document.getElementById('app').innerHTML = h;
  Array.prototype.forEach.call(document.querySelectorAll('button:not([disabled])'), (b) => {
    b.tabIndex = 0;
  });
  drawArc();
  announce();
  let inp =
      document.getElementById('fs') ||
      document.getElementById('ans') ||
      document.getElementById('fm') ||
      document.getElementById('d1') ||
      document.getElementById(focusPiece === 'p2' ? 'a2' : 'a1') ||
      document.getElementById('a1') ||
      document.getElementById('a2'),
    tgt = inp;
  if (!tgt && user) {
    const root = document.getElementById('app'),
      pq = root.querySelector('.opt:not([disabled])');
    if (pq && (problem.phase !== 'done' || problem.justPred)) tgt = pq;
    else if (problem.phase === 'foil') {
      const nx = ORDER.filter((k) => {
        return !problem.steps[k].done;
      })[0];
      tgt = root.querySelector(`.letter[data-k="${nx || 'F'}"], .cell[data-k="${nx || 'F'}"]`);
    } else if (problem.phase === 'pick')
      tgt = root.querySelector(`[data-act="pick"][data-k="${problem.lastPick || 'F'}"]`);
    else if (problem.phase === 'done') tgt = document.getElementById('result');
  }
  if (tgt && tgt === inp) {
    try {
      tgt.focus({ preventScroll: true });
    } catch (err) {
      tgt.focus();
    }
  } else if (tgt) tgt.focus();
  problem.justPred = false;
  if (problem.phase === 'done') mountDesmos();
}

// ======================================================================
// GRAPHS
// graphView() draws the built-in SVG graph; the Desmos embed replaces it when Desmos loads.
// ======================================================================
function fmtn(n) {
  return (n < 0 ? '−' : '') + fmtAbs(n);
}
function niceStep(r) {
  const raw = r / 6,
    p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)),
    m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}
function asciiEqs() {
  const a = problem.a,
    b = problem.b,
    s = nz(a + b),
    p = nz(a * b);
  function av(n) {
    const f = frac(n);
    return f.d === 1 ? `${f.n}` : `(${f.n}/${f.d})`;
  }
  function fa(n) {
    return `(x${n < 0 ? '-' : '+'}${av(n)})`;
  }
  return [
    `y=${fa(a)}${fa(b)}\ny=x^2`,
    s ? `${(s < 0 ? '-' : '+') + (Math.abs(s) === 1 ? '' : av(s))}x` : '',
    `${p < 0 ? '-' : '+'}${av(p)}`,
  ].join('');
}
function pasteHint() {
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
  if (touch) {
    const eq = asciiEqs().split('\n');
    return [
      `Tap the graph to open Desmos, then type these two lines there: `,
      `<span class="m eq">${eq[0]}</span> and <span class="m eq">${eq[1]}</span>`,
    ].join('');
  }
  return [
    `Click the graph to copy the equations and open Desmos. In Desmos, click the first`,
    ` empty line and press the keys <kbd>${mac ? 'command' : 'Ctrl'}</kbd> + `,
    `<kbd>v</kbd> to paste. Both curves appear.`,
  ].join('');
}
function graphView(w) {
  const a = problem.a,
    b = problem.b,
    s = nz(a + b),
    p = nz(a * b),
    r1 = -a,
    r2 = -b;
  const f = function (x) {
    return (x + a) * (x + b);
  };
  const g = w
    ? function (x) {
        return w[2] * x * x + w[1] * x + w[0];
      }
    : function (x) {
        return x * x + s * x + p;
      };
  const x0 = Math.min(r1, r2, 0) - 3,
    x1 = Math.max(r1, r2, 0) + 3;
  let y0 = Math.min(f(-s / 2), 0),
    y1 = Math.max(f(x0), f(x1), 0),
    pad = (y1 - y0) * 0.1;
  y0 -= pad;
  y1 += pad;
  const W = 600,
    H = 320,
    M = 10;
  const X = function (x) {
      return M + ((x - x0) / (x1 - x0)) * (W - 2 * M);
    },
    Y = function (y) {
      return H - M - ((y - y0) / (y1 - y0)) * (H - 2 * M);
    };
  function path(fn) {
    let d = '';
    for (let i = 0; i <= 120; i++) {
      const x = x0 + ((x1 - x0) * i) / 120;
      d += [
        `${(i ? 'L' : 'M') + X(x).toFixed(1)} `,
        Math.max(-2000, Math.min(2000, Y(fn(x)))).toFixed(1),
      ].join('');
    }
    return d;
  }
  let o = [
    `<line class="ax" x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}"/>`,
    `<line class="ax" y1="0" y2="${H}" x1="${X(0)}" x2="${X(0)}"/>`,
  ].join('');
  let sx = niceStep(x1 - x0),
    sy = niceStep(y1 - y0),
    k,
    below = Y(0) + 20 < H;
  for (k = Math.ceil(x0 / sx) * sx; k <= x1; k += sx) {
    if (k === 0 || (!w && (k === r1 || k === r2))) continue;
    o += [
      `<line class="ax" x1="${X(k)}" x2="${X(k)}" y1="${Y(0) - 4}" y2="${Y(0) + 4}"/>`,
      `<text text-anchor="middle" x="${X(k)}" y="${Y(0) + (below ? 17 : -9)}">${fmtn(k)}`,
      `</text>`,
    ].join('');
  }
  const leftOk = X(0) > 40;
  for (k = Math.ceil(y0 / sy) * sy; k <= y1; k += sy) {
    if (k === 0 || (!w && Math.abs(k - p) < sy * 0.4)) continue;
    o += [
      `<line class="ax" y1="${Y(k)}" y2="${Y(k)}" x1="${X(0) - 4}" x2="${X(0) + 4}"/>`,
      `<text text-anchor="${leftOk ? 'end' : 'start'}" x="${X(0) + (leftOk ? -8 : 8)}"`,
      ` y="${Y(k) + 4}">${fmtn(k)}</text>`,
    ].join('');
  }
  o += [
    `<path class="band" d="${path(f)}"/>`,
    `<path class="thin${w ? ' wrong' : ''}" d="${path(g)}"/>`,
  ].join('');
  if (!w) {
    (r1 === r2 ? [r1] : [r1, r2]).forEach((r) => {
      o += [
        `<circle r="5" cx="${X(r)}" cy="${Y(0)}"/>`,
        `<text class="pt" text-anchor="middle" x="${X(r)}" y="${Y(0) + (below ? 19 : -11)}">x`,
        ` = ${fmtn(r)}</text>`,
      ].join('');
    });
    const right = X(0) < W - 90;
    o += [
      `<circle r="5" cx="${X(0)}" cy="${Y(p)}"/>`,
      `<text class="pt" text-anchor="${right ? 'start' : 'end'}"`,
      ` x="${X(0) + (right ? 10 : -10)}" y="${Y(p) + (p < 0 ? 16 : -8)}">(0, ${fmtn(p)})`,
      `</text>`,
    ].join('');
  }
  function sn(n) {
    return (n < 0 ? '− ' : '+ ') + fmtAbs(n);
  }
  const it = function (t) {
    return t.replace(/x/g, '<i>x</i>');
  };
  return [
    `<div class="graph"${w ? ' style="margin-top:1rem"' : ''}>`,
    `<h3>`,
    w ? 'Your answer next to the original' : 'Two ways to write it, one curve',
    `</h3><div class="legend"><span><i class="sw-band"></i>`,
    `<span class="m">y = ${it(`(x ${sn(a)})(x ${sn(b)})`)}</span></span>`,
    `<span><i class="sw-thin${w ? ' wrong' : ''}"></i>`,
    `<span class="m">${w ? 'your answer: ' : ''}y = ${it(poly(w || [p, s, 1]))}</span>`,
    `</span></div>`,
    w
      ? ''
      : '<p class="pre">The thin line sits exactly on top of the thick band, so both forms' +
        ' give the same y for every x. The marked points are where the curve crosses the' +
        ' x-axis and the y-axis. Knowing these is helpful for plotting the curve yourself.' +
        '</p>',
    w
      ? ''
      : '<div id="dwrap" hidden><div id="dcalc" role="group" aria-label="Interactive Desmos' +
        ' graph of both forms"></div><p class="cap">This is a live Desmos graph. Drag to move' +
        ' it, and pinch or scroll to zoom. Open the full calculator to edit the equations or' +
        ' hear the graph.</p><p class="row"><button type="button" class="btn quiet"' +
        ' data-act="expand" aria-expanded="false">Open the full calculator</button></p></div>' +
        '<div id="dfallback">',
    w
      ? ''
      : '<a class="glink" href="https://www.desmos.com/calculator" target="_blank"' +
        ' rel="noopener" data-act="desmos" title="Click to copy the equations and open' +
        ' Desmos" aria-label="Graph of the factored form and the simplified form. The two' +
        ' curves overlap exactly. Activate to copy both equations and open Desmos in a new' +
        ' tab.">',
    `<svg viewBox="0 0 ${W} ${H}"`,
    w
      ? ' role="img" aria-label="Graph of the original product and your answer. The two' +
        ' curves do not match."'
      : ' aria-hidden="true"',
    `>${o}</svg>${w ? '' : '</a>'}`,
    w
      ? '<p>If your answer equalled the original, the red line would sit on the blue band' +
        ' everywhere. Where it leaves the band, the two give different values.</p></div>'
      : `<p class="cap">${pasteHint()} <span id="copied"></span></p></div></div>`,
  ].join('');
}
let calc = null;
let desmosState = 0;
let desmosWaiters = [];
const DESMOS_SRC =
  'https://www.desmos.com/api/v1.13/calculator.js?apiKey=5081d9c63e55412d91a8755cccfc58b1';
function loadDesmos(cb) {
  if (typeof window === 'undefined') return;
  if (window.Desmos) {
    if (cb) cb();
    return;
  }
  if (cb) desmosWaiters.push(cb);
  if (desmosState) return;
  desmosState = 1;
  const sc = document.createElement('script');
  sc.src = DESMOS_SRC;
  sc.async = true;
  sc.onload = function () {
    const w = desmosWaiters;
    desmosWaiters = [];
    w.forEach((f) => {
      f();
    });
  };
  sc.onerror = function () {
    desmosWaiters = [];
  };
  document.head.appendChild(sc);
}
function graphBounds() {
  const a = problem.a,
    b = problem.b,
    s = nz(a + b),
    r1 = -a,
    r2 = -b;
  const f = function (x) {
    return (x + a) * (x + b);
  };
  const x0 = Math.min(r1, r2, 0) - 3,
    x1 = Math.max(r1, r2, 0) + 3;
  const y0 = Math.min(f(-s / 2), 0),
    y1 = Math.max(f(x0), f(x1), 0),
    pad = (y1 - y0) * 0.1;
  return { left: x0, right: x1, bottom: y0 - pad, top: y1 + pad };
}
function desmosLatex() {
  const a = problem.a,
    b = problem.b,
    s = nz(a + b),
    p = nz(a * b);
  function sg(n) {
    return (n < 0 ? '-' : '+') + ltx(n);
  }
  return [
    `y=\\left(x${sg(a)}\\right)\\left(x${sg(b)}\\right)`,
    `y=x^{2}${s ? `${(s < 0 ? '-' : '+') + (Math.abs(s) === 1 ? '' : ltx(s))}x` : ''}${sg(p)}`,
  ];
}
function mountDesmos() {
  const box = document.getElementById('dcalc'),
    wrap = document.getElementById('dwrap'),
    fb = document.getElementById('dfallback');
  if (!box || !wrap || calc) return;
  if (!window.Desmos || !window.Desmos.GraphingCalculator) {
    loadDesmos(mountDesmos);
    return;
  }
  try {
    wrap.hidden = false;
    calc = window.Desmos.GraphingCalculator(box, {
      expressions: false,
      keypad: false,
      settingsMenu: false,
      zoomButtons: true,
      border: false,
      xAxisLabel: 'x',
      yAxisLabel: 'y',
    });
    const lx = desmosLatex();
    calc.setExpression({
      id: 'factored',
      latex: lx[0],
      color: '#2d70b3',
      lineWidth: 9,
      lineOpacity: 0.75,
    });
    calc.setExpression({
      id: 'expanded',
      latex: lx[1],
      color: '#000000',
      lineWidth: 2,
      lineOpacity: 1,
    });
    const pts = (
      problem.a === problem.b
        ? [[-problem.a, 0]]
        : [
            [-problem.a, 0],
            [-problem.b, 0],
          ]
    ).concat([[0, nz(problem.a * problem.b)]]);
    pts.forEach((pt, i) => {
      calc.setExpression({
        id: `pt${i}`,
        latex: [
          `\\left(${pt[0] < 0 ? '-' : ''}${ltx(pt[0])},${pt[1] < 0 ? '-' : ''}${ltx(pt[1])}`,
          `\\right)`,
        ].join(''),
        color: '#000000',
        showLabel: true,
      });
    });
    calc.setMathBounds(graphBounds());
    if (fb) fb.hidden = true;
  } catch (err) {
    wrap.hidden = true;
    if (fb) fb.hidden = false;
    calc = null;
  }
}

// ======================================================================
// ARCS BETWEEN THE TERMS BEING MULTIPLIED
// Positions are measured from the live page, so these redraw on resize.
// ======================================================================
function dotPath(pts) {
  return pts
    .map((q) => {
      return `M${q[0].toFixed(1)} ${q[1].toFixed(1)} l0.01 0`;
    })
    .join(' ');
}
function drawArc() {
  drawPieceArcs();
  const wrap = document.getElementById('wrap'),
    path = document.getElementById('arcp'),
    dots = document.getElementById('arcd');
  if (!wrap || !path) return;
  const setDots = function (dv, stroke) {
    if (dots) {
      dots.setAttribute('d', dv);
      dots.style.stroke = stroke || '';
    }
  };
  const meth = problem.level === 1 ? session.method : 'none';
  if (meth === 'dist' && problem.phase === 'foil')
    Array.prototype.forEach.call(wrap.querySelectorAll('.t'), (el) => {
      el.classList.remove('ol');
    });
  if (meth === 'dist' && problem.phase === 'foil' && problem.distribute.stage === 'split') {
    const second = focusBlank === 'd2',
      fromEl = wrap.querySelector('[data-t="blk"]'),
      toEl = wrap.querySelector(`[data-t="${second ? 'b' : 'x2'}"]`);
    fromEl.classList.add('ol');
    toEl.classList.add('ol');
    const wr = wrap.getBoundingClientRect(),
      from = fromEl.getBoundingClientRect(),
      to = toEl.getBoundingClientRect();
    const ax = from.left + from.width / 2 - wr.left,
      bx = to.left + to.width / 2 - wr.left,
      y0 = from.top - 1 - wr.top,
      col = second ? 'var(--o)' : 'var(--f)';
    path.style.stroke = col;
    path.setAttribute(
      'd',
      [
        `M${ax.toFixed(1)} ${y0.toFixed(1)} Q${((ax + bx) / 2).toFixed(1)}`,
        ` ${(y0 - from.height * 0.75).toFixed(1)} ${bx.toFixed(1)} ${y0.toFixed(1)}`,
      ].join(''),
    );
    setDots(
      dotPath([
        [ax, y0],
        [bx, y0],
      ]),
      col,
    );
    return;
  }
  path.style.stroke = '';
  if (!problem.active || meth !== 'foil') {
    path.setAttribute('d', '');
    setDots('');
    return;
  }
  const d = def(problem.active),
    w = wrap.getBoundingClientRect();
  const r1 = wrap.querySelector(`[data-t="${d.t[0]}"]`).getBoundingClientRect();
  const r2 = wrap.querySelector(`[data-t="${d.t[1]}"]`).getBoundingClientRect();
  const above = d.t[0] === 'x1';
  const x1 = r1.left + r1.width / 2 - w.left,
    x2 = r2.left + r2.width / 2 - w.left;
  const y = (above ? r1.top - 1 : r1.bottom + 1) - w.top,
    cy = y + (above ? -1 : 1) * r1.height * 0.8;
  path.setAttribute(
    'd',
    [
      `M${x1.toFixed(1)} ${y.toFixed(1)} Q${((x1 + x2) / 2).toFixed(1)} ${cy.toFixed(1)}`,
      ` ${x2.toFixed(1)} ${y.toFixed(1)}`,
    ].join(''),
  );
  setDots(
    dotPath([
      [x1, y],
      [x2, y],
    ]),
  );
}

// ======================================================================
// EVENT HANDLERS AND STARTUP
// ======================================================================
if (typeof document !== 'undefined') {
  const app = document.getElementById('app');
  app.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.getAttribute('data-act'),
      k = el.getAttribute('data-k');
    if (act === 'sq') {
      const inp =
        document.getElementById('ans') ||
        document.getElementById('fs') ||
        document.getElementById(focusPiece === 'p2' ? 'a2' : 'a1') ||
        document.getElementById('a2');
      if (!inp) return;
      const s = inp.selectionStart == null ? inp.value.length : inp.selectionStart,
        en = inp.selectionEnd == null ? s : inp.selectionEnd;
      const ins = /x$/i.test(inp.value.slice(0, s)) ? '²' : 'x²';
      const head = tidy(inp.value.slice(0, s) + ins);
      inp.value = tidy(inp.value.slice(0, s) + ins + inp.value.slice(en));
      inp.focus();
      inp.setSelectionRange(
        Math.min(head.length, inp.value.length),
        Math.min(head.length, inp.value.length),
      );
      return;
    }
    if (act === 'desmos') {
      const done = function (ok) {
        const text = ok
          ? 'Copied.'
          : `Could not copy. Type these into Desmos: ${asciiEqs().replace('\n', '  and  ')}`;
        const note = document.getElementById('copied'),
          live = document.getElementById('live');
        if (note) note.textContent = text;
        if (live) live.textContent = text;
      };
      try {
        navigator.clipboard.writeText(asciiEqs()).then(
          () => {
            done(true);
          },
          () => {
            done(false);
          },
        );
      } catch (err) {
        done(false);
      }
      return;
    }
    if (act === 'expand') {
      const big = el.getAttribute('aria-expanded') !== 'true',
        box = document.getElementById('dcalc');
      el.setAttribute('aria-expanded', big ? 'true' : 'false');
      el.textContent = big ? 'Back to the small graph' : 'Open the full calculator';
      if (box) {
        box.style.height = big ? 'min(78vh, 39rem)' : '';
        box.classList.toggle('big', big);
      }
      if (calc) {
        calc.updateSettings({ expressions: big, keypad: big, settingsMenu: big });
        if (calc.resize) calc.resize();
      }
      return;
    }
    if (act === 'method') {
      session.method = el.getAttribute('data-v');
      newProblem(true, true);
      const lv = document.getElementById('live'),
        mname = { foil: 'FOIL', box: 'Area', dist: 'Distribute' }[session.method];
      if (lv)
        setTimeout(() => {
          lv.textContent = `Method: ${mname}. Same problem.`;
        }, 120);
      const mb = document.querySelector('.meth[aria-pressed="true"]');
      if (mb) mb.focus();
      return;
    }
    if (act === 'showsplit') {
      problem.missed = true;
      problem.distribute.stage = 'pieces';
      problem.distribute.tried = [];
      problem.msg = {
        kind: 'info',
        text: `The factor (x ${sgn(problem.a)}) multiplies each of the terms.`,
      };
      render(true);
      return;
    }
    if (act === 'showpiece') {
      problem.missed = true;
      if (!completePiece(el.getAttribute('data-p')))
        problem.msg = { kind: 'info', text: 'Here it is. Now the other piece.' };
      render(true);
      return;
    }
    if (act === 'judge') {
      judge(el.getAttribute('data-v'));
      problem.justPred = true;
    } else if (act === 'pred') {
      predict(el.getAttribute('data-q'), el.getAttribute('data-v'));
      problem.justPred = true;
    } else if (act === 'step') {
      problem.active = k;
      problem.msg = null;
    } else if (act === 'pick') pick(k);
    else if (act === 'show') {
      problem.steps[problem.active].done = true;
      problem.missed = true;
      const left = ORDER.filter((x) => {
        return !problem.steps[x].done;
      });
      if (left.length)
        problem.msg = {
          kind: 'info',
          text:
            session.method === 'box'
              ? 'Here it is. Pick another cell.'
              : `Here it is. Next, click ${left[0]}.`,
        };
      else {
        problem.phase = 'pick';
        problem.active = null;
        problem.msg = null;
      }
    } else if (act === 'showfinal' || act === 'showfactored') {
      problem.missed = true;
      problem.shownFinal = true;
      finish();
    } else if (act === 'showfour') {
      problem.missed = true;
      ORDER.forEach((x) => {
        problem.steps[x].done = true;
      });
      problem.phase = 'final';
      problem.msg = {
        kind: 'info',
        text: 'Here are the four products. Now combine the like terms.',
      };
    } else if (act === 'showpair') {
      problem.missed = true;
      let hit = problem.factoring.pairs.filter((r) => {
        return (r.m === problem.a && r.n === problem.b) || (r.m === problem.b && r.n === problem.a);
      })[0];
      if (!hit) {
        hit = { m: problem.a, n: problem.b };
        problem.factoring.pairs.push(hit);
      }
      hit.exp = true;
      hit.judged = true;
      hit.match = true;
      problem.factoring.pairs = problem.factoring.pairs.filter((r) => {
        return r.judged;
      });
      problem.factoring.found = true;
      problem.msg = { kind: 'info', text: 'Here is the pair that works.' };
    } else if (act === 'steps') {
      const gs = session[session.mode];
      gs.level = 1;
      gs.clean = 0;
      gs.rough = 0;
      newProblem(true);
      return;
    } else if (act === 'new') {
      newProblem(true);
      return;
    }
    render(true);
  });
  app.addEventListener('keydown', (e) => {
    const d =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0;
    const el = e.target.closest ? e.target.closest('.letter, button.slot, .opt') : null;
    if (!d || !el) return;
    const items = Array.prototype.slice.call(
      el.parentNode.querySelectorAll('button:not([disabled])'),
    );
    const n = items[(items.indexOf(el) + d + items.length) % items.length];
    if (n) {
      e.preventDefault();
      n.focus();
    }
  });
  const tidyInput = function (e) {
    const t = e.target;
    if (['ans', 'fs', 'a1', 'a2'].indexOf(t.id) < 0 || e.isComposing) return;
    const next = tidy(t.value);
    if (next === t.value) return;
    const pos = t.selectionStart == null ? t.value.length : t.selectionStart;
    const head = tidy(t.value.slice(0, pos));
    t.value = next;
    const at = Math.min(head.length, next.length);
    t.setSelectionRange(at, at);
  };
  app.addEventListener('focusin', (e) => {
    if (e.target.id === 'd1' || e.target.id === 'd2') {
      focusBlank = e.target.id;
      drawArc();
    }
    if (e.target.id === 'a1' || e.target.id === 'a2') {
      focusPiece = e.target.id === 'a1' ? 'p1' : 'p2';
      drawPieceArcs();
    }
  });
  app.addEventListener('input', tidyInput);
  app.addEventListener('compositionend', tidyInput);
  app.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target.getAttribute('data-form'),
      val = function (id) {
        const x = document.getElementById(id);
        return x ? x.value : '';
      };
    if (form === 'piece') {
      const which = e.target.getAttribute('data-p'),
        pid = which === 'p1' ? 'a1' : 'a2',
        pv = val(pid);
      checkPiece(pv, which);
      render(true);
      const pi = document.getElementById(pid);
      if (pi && problem.msg && problem.msg.kind === 'bad' && parse(pv).err) pi.value = pv;
      return;
    }
    const hop = function (idA, idB) {
      const A = document.getElementById(idA),
        B = document.getElementById(idB);
      if (!A || !B) return false;
      if (A.value.trim() && !B.value.trim()) {
        B.focus();
        return true;
      }
      if (!A.value.trim() && B.value.trim()) {
        A.focus();
        return true;
      }
      return false;
    };
    if (form === 'split') {
      if (hop('d1', 'd2')) return;
      checkSplit(val('d1'), val('d2'));
      render(true);
      return;
    }
    if (form === 'pair') {
      if (hop('fm', 'fn')) return;
      checkPair(val('fm'), val('fn'));
      render(true);
      return;
    }
    if (form === 'expand') {
      const ev = val('fs');
      checkExpand(ev);
      render(true);
      const ei = document.getElementById('fs');
      if (ei && problem.msg && problem.msg.kind === 'bad' && parse(ev).err) ei.value = ev;
      return;
    }
    const v = val('ans');
    if (form === 'factored') {
      checkFactored(v);
      render(true);
      if (problem.msg && /^Write it like/.test(problem.msg.text)) {
        const fi = document.getElementById('ans');
        if (fi) fi.value = v;
      }
      return;
    }
    if (problem.phase === 'foil') checkStep(v);
    else if (problem.phase === 'four') checkFour(v);
    else checkFinal(v);
    const keep = problem.msg && problem.msg.kind === 'bad' && parse(v).err;
    render(true);
    if (keep) {
      const inp = document.getElementById('ans');
      if (inp) inp.value = v;
    }
  });
  const optBtn = document.getElementById('optbtn');
  const optPanel = document.getElementById('opts');
  if (optBtn && optPanel)
    optBtn.addEventListener('click', () => {
      const open = optBtn.getAttribute('aria-expanded') !== 'true';
      optBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      optPanel.hidden = !open;
    });
  [
    ['o-sq', 'squares'],
    ['o-fr', 'fractions'],
  ].forEach((pair) => {
    const box = document.getElementById(pair[0]);
    if (box)
      box.addEventListener('change', () => {
        options[pair[1]] = !!box.checked;
        newProblem(false);
        box.focus();
        const lv = document.getElementById('live'),
          what = pair[1] === 'squares' ? 'Perfect squares only' : 'Fractions';
        if (lv)
          setTimeout(() => {
            lv.textContent = `${what + (box.checked ? ' on' : ' off')}. New problem.`;
          }, 120);
      });
  });
  Array.prototype.forEach.call(document.querySelectorAll('.mode'), (btn) => {
    btn.addEventListener('click', () => {
      session.mode = btn.getAttribute('data-mode');
      Array.prototype.forEach.call(document.querySelectorAll('.mode'), (o) => {
        o.setAttribute('aria-pressed', o === btn ? 'true' : 'false');
      });
      newProblem(true);
    });
  });
  window.addEventListener('resize', drawArc);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawArc);
  loadDesmos();
  newProblem(true);
}
