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
// result through exact(); formatMagnitude() turns a number back into text
// like "3/2", and stackFractions() draws that as a stacked fraction.
//
// tests/simulate.js drives hundreds of random problems through this code.
// ======================================================================
const FOIL_ORDER = ['F', 'O', 'I', 'L'];
const STEP_NAMES = { F: 'First', O: 'Outer', I: 'Inner', L: 'Last' };
const options = { squares: false, fractions: false };
let problem = {};
// Which Distribute box the student is typing in, so the arcs can follow it.
let focusPiece = null;
let focusBlank = 'blank-1';
const session = {
  mode: 'foil',
  method: 'foil',
  foil: { level: 1, clean: 0, rough: 0, max: 3 },
  factor: { level: 1, clean: 0, rough: 0, max: 2 },
};

// ======================================================================
// NUMBERS AND FORMATTING
// ======================================================================
// Round to the nearest 1/3600 so that equal fractions are equal numbers.
// 3600 is a common multiple of every denominator the page can produce.
function exact(x) {
  return Math.round(x * 3600) / 3600;
}

// The magnitude of x as a fraction in lowest terms.
function toFraction(x) {
  x = Math.abs(x);
  for (let denominator = 1; denominator <= 3600; denominator++) {
    const scaled = x * denominator;
    if (Math.abs(scaled - Math.round(scaled)) < 1e-7)
      return { numerator: Math.round(scaled), denominator };
  }
  return { numerator: Math.round(x * 3600), denominator: 3600 };
}

// A number without its sign, as text: "5" or "3/2".
function formatMagnitude(x) {
  const fraction = toFraction(x);
  return fraction.denominator === 1
    ? `${fraction.numerator}`
    : `${fraction.numerator}/${fraction.denominator}`;
}

// The same, as a screen reader should say it: "3 over 2".
function spokenMagnitude(x) {
  const fraction = toFraction(x);
  return fraction.denominator === 1
    ? `${fraction.numerator}`
    : `${fraction.numerator} over ${fraction.denominator}`;
}

// The same, in the LaTeX that Desmos expects.
function latexNumber(x) {
  const fraction = toFraction(x);
  return fraction.denominator === 1
    ? `${fraction.numerator}`
    : `\\frac{${fraction.numerator}}{${fraction.denominator}}`;
}

// Read a typed number: an integer, a decimal or a fraction like -3/2.
function parseNumber(raw) {
  const cleaned = String(raw).replace(/\s+/g, '').replace(/[−–—]/g, '-');
  const match = /^([+-]?)(\d+(?:\.\d+)?)(?:\/(\d+))?$/.exec(cleaned);
  if (!match || (match[3] && +match[3] === 0)) return null;
  const value = +match[2] / (match[3] ? +match[3] : 1);
  return exact(match[1] === '-' ? -value : value);
}

function gcd(a, b) {
  return b ? gcd(b, a % b) : a;
}

function randomSignedInteger(max) {
  const magnitude = 1 + Math.floor(Math.random() * max);
  return Math.random() < 0.5 ? -magnitude : magnitude;
}

function randomFraction(halves) {
  const denominators = halves ? [2, 2, 2, 3, 4] : [2, 2, 3, 4, 5];
  const denominator = denominators[Math.floor(Math.random() * denominators.length)];
  let numerator;
  do {
    numerator = 1 + Math.floor(Math.random() * (denominator === 2 ? 9 : 7));
  } while (gcd(numerator, denominator) !== 1);
  return exact(((Math.random() < 0.5 ? -1 : 1) * numerator) / denominator);
}

function randomNumber() {
  return randomSignedInteger(12);
}

// One term without its sign: "7x", "x²", "3/2". pow is the power of x.
function unsignedTerm(coefficient, power) {
  const magnitude = Math.abs(coefficient);
  if (power === 0) return formatMagnitude(magnitude);
  return `${magnitude === 1 ? '' : formatMagnitude(magnitude)}x${power === 2 ? '²' : ''}`;
}

// A term as it appears first in an expression: "−7x".
function signedTerm(coefficient, power) {
  return (coefficient < 0 ? '−' : '') + unsignedTerm(coefficient, power);
}

// A term as it appears after another one: "− 7x" or "+ 7x".
function joinedTerm(coefficient, power) {
  return (coefficient < 0 ? '− ' : '+ ') + unsignedTerm(coefficient, power);
}

// A number written as a factor in a product: negatives get parentheses.
function asFactor(number) {
  return number < 0 ? `(−${formatMagnitude(number)})` : formatMagnitude(number);
}

// coefs = [constant, x coefficient, x² coefficient] as text: "x² + 4x − 21".
function polynomialText(coefs) {
  let text = '';
  for (let power = 2; power >= 0; power--) {
    if (coefs[power] === 0) continue;
    text += text ? ` ${joinedTerm(coefs[power], power)}` : signedTerm(coefs[power], power);
  }
  return text || '0';
}

// The four products of (x + a)(x + b). For each letter: which two terms of the
// expression are multiplied, how each is written, and the product's
// coefficient and power of x.
function stepInfo(letter) {
  const a = problem.a;
  const b = problem.b;
  if (letter === 'F') return { terms: ['x1', 'x2'], left: 'x', right: 'x', pow: 2, coef: 1 };
  if (letter === 'O') return { terms: ['x1', 'b'], left: 'x', right: asFactor(b), pow: 1, coef: b };
  if (letter === 'I') return { terms: ['a', 'x2'], left: asFactor(a), right: 'x', pow: 1, coef: a };
  return { terms: ['a', 'b'], left: asFactor(a), right: asFactor(b), pow: 0, coef: exact(a * b) };
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const SUPERSCRIPT_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
function toSuperscript(number) {
  return String(number)
    .split('')
    .map((digit) => SUPERSCRIPT_DIGITS.charAt(+digit))
    .join('');
}

function fromSuperscript(text) {
  return text
    .split('')
    .map((character) => SUPERSCRIPT_DIGITS.indexOf(character))
    .join('');
}

// Tidy what is typed: x^2 becomes x², and products of x such as xx or x²x
// collapse into a single power.
function tidyTyping(text) {
  text = text.replace(/\^(\d)/g, (match, digit) => SUPERSCRIPT_DIGITS.charAt(+digit));
  return text.replace(/x[⁰¹²³⁴⁵⁶⁷⁸⁹]*(?:[*·×]?x[⁰¹²³⁴⁵⁶⁷⁸⁹]*)+/gi, (run) => {
    let power = 0;
    run.replace(/x([⁰¹²³⁴⁵⁶⁷⁸⁹]*)/gi, (match, exponent) => {
      power += exponent ? +fromSuperscript(exponent) : 1;
      return match;
    });
    return `x${power === 1 ? '' : toSuperscript(power)}`;
  });
}

function prettyTyping(raw) {
  return tidyTyping(raw.trim()).replace(/-/g, '−');
}

// ======================================================================
// READING WHAT THE STUDENT TYPED
// parse() turns text such as "x^2 - 3/2x + 4" into coefficients [c0, c1, c2].
// ======================================================================
function parseExpression(raw) {
  let text = tidyTyping(
    raw
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[−–—]/g, '-')
      .replace(/[()]/g, '')
      .replace(/[·×]/g, '*'),
  );
  text = text.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (match) => `^${fromSuperscript(match)}`);
  if (!text) return { err: 'empty' };
  const politeMatch = /^([+-]?)x\*\(?([+-]?)(\d+)\)?$/.exec(
    raw.toLowerCase().replace(/\s+/g, '').replace(/[−–—]/g, '-').replace(/[·×]/g, '*'),
  );
  if (politeMatch) {
    const negative = (politeMatch[1] === '-') !== (politeMatch[2] === '-');
    return {
      err: [
        `It's more polite to put the number in front of the variable. Write`,
        ` ${negative ? '−' : ''}${politeMatch[3]}x instead of`,
        ` x*${politeMatch[2] === '-' ? `(−${politeMatch[3]})` : politeMatch[3]} to be a polite mathematician.`,
      ].join(''),
    };
  }
  const timesXMatch = /^[+-]?\d+\*x$/.exec(text);
  if (timesXMatch)
    return {
      err: `You can leave out the multiplication sign. Write ${prettyTyping(text.replace('*', ''))}.`,
    };
  if (text.indexOf('*') >= 0) return { err: 'star' };
  const ambiguous = /x(\d+)/.exec(text);
  if (ambiguous)
    return {
      err: [
        ambiguous[1] === '2'
          ? 'x2 could mean two things. For x squared, type x^2. For 2 times x, '
          : `For x times ${ambiguous[1]}, `,
        `it's more polite to put the number first: write ${ambiguous[1]}x.`,
      ].join(''),
    };
  text = text.replace(/\+-|-\+/g, '-').replace(/--/g, '+');
  const parts = text.match(/[+-]?[^+-]+/g);
  if (!parts || parts.join('') !== text) return { err: 'read' };
  const coefs = [0, 0, 0];
  let other = false;
  let xTermCount = 0;
  let single = null;
  const terms = [];
  for (let i = 0; i < parts.length; i++) {
    const match = /^([+-]?)(\d+(?:\.\d+)?)?(?:\/(\d+))?(?:(x)(?:\^(\d+))?)?(?:\/(\d+))?$/.exec(
      parts[i],
    );
    if (!match) return { err: 'read' };
    const hasX = !!match[4];
    const power = hasX ? (match[5] ? +match[5] : 1) : 0;
    const denominator = match[3] || match[6];
    if (
      (match[3] && match[6]) ||
      (match[3] && match[2] === undefined) ||
      (!hasX && match[2] === undefined) ||
      (denominator && +denominator === 0)
    )
      return { err: 'read' };
    const coef =
      exact((match[2] === undefined ? 1 : +match[2]) / (denominator ? +denominator : 1)) *
      (match[1] === '-' ? -1 : 1);
    if (power > 2) other = true;
    else coefs[power] = exact(coefs[power] + coef);
    if (power === 1) xTermCount++;
    single = { pow: power, coef };
    terms.push(`${power}:${coef}`);
  }
  return { coefs, other, termCount: parts.length, xTermCount, single, norm: text, terms };
}

function readErrorMessage(error) {
  if (error.indexOf(' ') > 0) return error;
  if (error === 'empty') return 'Type an answer first.';
  if (error === 'star')
    return 'Multiply it out before you type it. For example, write 7x for x times 7.';
  return "I couldn't read that. Try something like x^2, -3x, or 12.";
}

// ======================================================================
// MULTIPLY MODE: NEW PROBLEMS AND ANSWER CHECKS
// ======================================================================
// Pick the two numbers for a new problem, following the Options panel.
function chooseNumbers() {
  let a = randomNumber();
  let b = randomNumber();
  // About a quarter of problems are perfect squares, (x + a)(x + a), and an
  // eighth are differences of squares, (x + a)(x − a).
  const special = Math.random();
  const applySpecialCase = () => {
    if (special < 0.25) b = a;
    else if (special < 0.375) b = -a;
  };
  applySpecialCase();

  const useFractions = options.fractions && session.mode === 'foil';
  if (useFractions) {
    a = randomFraction(false);
    b = Math.random() < 0.5 ? randomSignedInteger(6) : randomFraction(false);
    applySpecialCase();
    if (Math.random() < 0.5) [a, b] = [b, a];
  }
  if (options.squares) {
    a = useFractions ? randomFraction(true) : randomSignedInteger(25);
    b = a;
  }
  return { a, b };
}

// Start a new problem and draw it. userAction is true when the student asked
// for it (so focus should move into it). keepNumbers reuses the current
// numbers, for switching method on the same problem.
function newProblem(userAction, keepNumbers) {
  const previous = problem;
  let { a, b } = chooseNumbers();
  if (keepNumbers && previous.a) {
    a = previous.a;
    b = previous.b;
  }

  const level = session[session.mode].level;
  const guidedMultiply = session.mode === 'foil' && level === 1;
  let phase = 'foil';
  if (session.mode === 'factor') phase = level === 1 ? 'pairs' : 'ffinal';
  else if (level === 2) phase = 'four';
  else if (level === 3) phase = 'final';

  // Each sign question is asked on about half of the guided problems.
  const skipLastSign = Math.random() < 0.5;
  const skipXSign = Math.random() < 0.5;

  problem = {
    a,
    b,
    level,
    phase,
    active: null, // the FOIL letter or area cell being worked on
    msg: null, // feedback to show: { kind: 'good' | 'bad' | 'info', text }
    steps: {}, // one entry per product: F, O, I, L
    picked: [],
    pairTried: [],
    finalTried: [],
    finalMisses: 0,
    fourTried: [],
    fourMisses: 0,
    distribute: {
      stage: 'split',
      miss: 0,
      done: { p1: false, p2: false },
      pieceMisses: { p1: 0, p2: 0 },
      tried: [],
    },
    factoring: { pairs: [], found: false, miss: 0, tried: [], finalMiss: 0 },
    // Prediction questions: null = still to ask, 'skip' or 'done' = not shown.
    pred: {
      L: !guidedMultiply || skipLastSign || session.method === 'dist' ? 'skip' : null,
      X: !guidedMultiply || skipXSign ? 'skip' : null,
      gx: null,
      gy: null,
    },
  };
  FOIL_ORDER.forEach((letter) => {
    problem.steps[letter] = { done: false, tried: [], misses: 0 };
  });
  makeAxisChoices();
  focusPiece = null;
  focusBlank = 'blank-1';
  render(userAction === true);
}

function checkStep(raw) {
  const letter = problem.active;
  const stepState = problem.steps[letter];
  const step = stepInfo(letter);
  const parsed = parseExpression(raw);
  if (parsed.err) {
    problem.msg = { kind: 'bad', text: readErrorMessage(parsed.err) };
    return;
  }
  if (parsed.termCount !== 1) {
    problem.msg = {
      kind: 'bad',
      text: 'This box takes just one term: the product of the two highlighted pieces.',
    };
    return;
  }
  const term = parsed.single;
  if (!parsed.other && term.pow === step.pow && term.coef === step.coef) {
    stepState.done = true;
    const left = FOIL_ORDER.filter((x) => !problem.steps[x].done);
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
  if (stepState.tried.some((x) => x.norm === parsed.norm)) {
    problem.msg = { kind: 'bad', text: 'You already tried that one.' };
    return;
  }
  stepState.tried.push({ norm: parsed.norm, show: prettyTyping(raw) });
  stepState.misses++;
  problem.missed = true;
  let text;
  if (term.pow === step.pow && term.coef === -step.coef)
    text = 'Right size, wrong sign. Look at the signs of the two pieces you are multiplying.';
  else if (term.coef === step.coef && term.pow !== step.pow)
    text = "The number is right. Check how many x's you are multiplying.";
  else text = 'Not quite. Multiply the two highlighted pieces.';
  problem.msg = { kind: 'bad', text };
}

function termKind(letter) {
  return letter === 'F' ? 'an x² term' : letter === 'L' ? 'a plain number' : 'an x term';
}

function pickTerm(letter) {
  problem.lastPick = letter;
  const i = problem.picked.indexOf(letter);
  if (i >= 0) {
    problem.picked.splice(i, 1);
    problem.msg = null;
    return;
  }
  problem.picked.push(letter);
  if (problem.picked.length < 2) {
    problem.msg = null;
    return;
  }
  const pair = problem.picked.slice().sort((x, y) => FOIL_ORDER.indexOf(x) - FOIL_ORDER.indexOf(y));
  problem.picked = [];
  if (pair[0] === 'O' && pair[1] === 'I') {
    problem.phase = 'final';
    problem.msg = {
      kind: 'good',
      text:
        exact(problem.a + problem.b) === 0
          ? 'Yes. Those are like terms, and here they add to zero.'
          : 'Yes. Both are a number times x, so they combine.',
    };
    return;
  }
  const first = stepInfo(pair[0]);
  const second = stepInfo(pair[1]);
  const label = `${signedTerm(first.coef, first.pow)} and ${signedTerm(second.coef, second.pow)}`;
  if (problem.pairTried.indexOf(label) < 0) problem.pairTried.push(label);
  problem.missed = true;
  problem.msg = {
    kind: 'bad',
    text: `${label} can't be combined: one is ${termKind(pair[0])}, the other is ${termKind(pair[1])}.`,
  };
}

function checkFinal(raw) {
  const parsed = parseExpression(raw);
  const want = [exact(problem.a * problem.b), exact(problem.a + problem.b), 1];
  if (parsed.err) {
    problem.msg = { kind: 'bad', text: readErrorMessage(parsed.err) };
    return;
  }
  const equal =
    !parsed.other &&
    parsed.coefs[0] === want[0] &&
    parsed.coefs[1] === want[1] &&
    parsed.coefs[2] === want[2];
  if (equal && parsed.xTermCount > 1) {
    problem.msg = {
      kind: 'bad',
      text: "That's equal, but the x terms aren't combined yet. Add them into one term.",
    };
    return;
  }
  if (equal) {
    finish();
    return;
  }
  if (problem.finalTried.some((x) => x.norm === parsed.norm)) {
    problem.msg = { kind: 'bad', text: 'You already tried that one.' };
    return;
  }
  problem.finalTried.push({ norm: parsed.norm, show: prettyTyping(raw) });
  problem.finalMisses++;
  problem.missed = true;
  problem.lastWrong = parsed.other ? null : parsed.coefs;
  let text = 'Not quite.';
  if (!parsed.other && parsed.coefs[2] === 1 && parsed.coefs[0] === want[0])
    text = [
      `The x² and the number are right. Add the two x terms again: ${signedTerm(problem.b, 1)}`,
      ` ${joinedTerm(problem.a, 1)}.`,
    ].join('');
  else if (!parsed.other && parsed.coefs[2] === 1 && parsed.coefs[1] === want[1])
    text = 'The x² and the x term are right. Check the plain number.';
  problem.msg = { kind: 'bad', text };
}

// ======================================================================
// SMALL HTML BUILDERS SHARED BY EVERY MODE
// ======================================================================
function triedHtml(list) {
  if (!list.length) return '';
  return [
    `<div class="tried-list"><span>Already tried:</span>`,
    list.map((x) => `<span class="chip">${escapeHtml(x.show || x)}</span>`).join(''),
    `</div>`,
  ].join('');
}

function messageHtml(extra) {
  if (!problem.msg && !extra) return '<p class="message"></p>';
  return [
    `<p class="message ${problem.msg ? problem.msg.kind : 'info'}">`,
    `<span>${problem.msg ? escapeHtml(problem.msg.text) : ''}</span>${extra || ''}</p>`,
  ].join('');
}

function inputHtml(label, brief) {
  return [
    `<form class="answer-form" data-form="1" autocomplete="off">`,
    `<input id="answer" type="text" aria-label="${label}" autocapitalize="off"`,
    ` autocorrect="off" spellcheck="false"><button type="button" class="button squared-button"`,
    ` tabindex="0" data-action="sq" aria-label="Insert squared">x²</button>`,
    `<button type="submit" class="button primary">Check</button></form>`,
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
  const progress = session[session.mode];
  if (problem.missed) {
    progress.clean = 0;
    progress.rough++;
    if (progress.rough >= 2 && progress.level > 1) {
      progress.level--;
      progress.rough = 0;
      problem.levelNote = 'down';
    }
  } else {
    progress.rough = 0;
    progress.clean++;
    if (progress.clean >= 3 && progress.level < progress.max) {
      progress.level++;
      progress.clean = 0;
      problem.levelNote = 'up';
    }
  }
}

function statusHtml() {
  const progress = session[session.mode];
  const pick =
    session.mode === 'foil' && progress.level === 1
      ? [
          `<span class="methods" role="group" aria-label="Method">`,
          [
            ['foil', 'FOIL'],
            ['box', 'Area'],
            ['dist', 'Distribute'],
          ]
            .map((method) =>
              [
                `<button type="button" class="button small method-button" data-action="method" data-value="${method[0]}"`,
                ` aria-pressed="${session.method === method[0]}">${method[1]}</button>`,
              ].join(''),
            )
            .join(''),
          `</span>`,
        ].join('')
      : '';
  return [
    `<p class="level"><span>Level ${progress.level} of ${progress.max}</span>${pick}`,
    progress.level > 1
      ? '<button type="button" class="button quiet small" data-action="steps">Bring back the steps</button>'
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

// The finished state shared by both modes: the result, any note, then the
// axis questions followed by the graph and the New problem button.
function doneHtml(resultHtml, shownMessage = 'Here is the answer.') {
  return [
    `<div class="work-area"><p class="message good">`,
    problem.shownFinal ? shownMessage : 'Correct.',
    `</p><p class="result" id="result" tabindex="-1">${resultHtml}`,
    `</p>${noteHtml()}${levelNoteHtml()}`,
    problem.pred.gx && problem.pred.gy
      ? [
          `${messageHtml() + graphView(null)}<div class="button-row">`,
          `<button type="button" class="button primary" data-action="new">New problem</button></div>`,
        ].join('')
      : predictionHtml(problem.pred.gx ? 'gy' : 'gx'),
    `</div>`,
  ].join('');
}

function checkFour(raw) {
  const parsed = parseExpression(raw);
  const want = [exact(problem.a * problem.b), exact(problem.a + problem.b), 1];
  if (parsed.err) {
    problem.msg = { kind: 'bad', text: readErrorMessage(parsed.err) };
    return;
  }
  const equal =
    !parsed.other &&
    parsed.coefs[0] === want[0] &&
    parsed.coefs[1] === want[1] &&
    parsed.coefs[2] === want[2];
  if (equal) {
    if (parsed.xTermCount <= 1 && parsed.termCount <= 3) {
      FOIL_ORDER.forEach((letter) => {
        problem.steps[letter].done = true;
      });
      finish();
      return;
    }
    const need = ['2:1', `1:${problem.b}`, `1:${problem.a}`, `0:${exact(problem.a * problem.b)}`]
      .sort()
      .join(' ');
    if (parsed.terms.slice().sort().join(' ') !== need) {
      problem.msg = {
        kind: 'bad',
        text:
          "That adds up to the right total, but these aren't the four separate products. Write" +
          ' First, Outer, Inner, and Last, one term each.',
      };
      return;
    }
    FOIL_ORDER.forEach((letter) => {
      problem.steps[letter].done = true;
    });
    problem.phase = 'final';
    problem.msg = {
      kind: 'good',
      text: 'All four products are right. Now combine the like terms.',
    };
    return;
  }
  if (problem.fourTried.some((x) => x.norm === parsed.norm)) {
    problem.msg = { kind: 'bad', text: 'You already tried that one.' };
    return;
  }
  problem.fourTried.push({ norm: parsed.norm, show: prettyTyping(raw) });
  problem.fourMisses++;
  problem.missed = true;
  const text =
    parsed.other || parsed.coefs[2] !== 1
      ? 'Check the First product.'
      : parsed.coefs[0] !== want[0]
        ? 'Check the Last product, especially its sign.'
        : 'Check the Outer and Inner products.';
  problem.msg = { kind: 'bad', text: `Not quite. ${text}` };
}

// ======================================================================
// FACTOR MODE
// ======================================================================
function parseInteger(raw) {
  const cleaned = String(raw).replace(/\s+/g, '').replace(/[−–—]/g, '-');
  return /^[+-]?\d+$/.test(cleaned) ? parseInt(cleaned, 10) : null;
}

function checkPair(mRaw, nRaw) {
  const first = parseInteger(mRaw);
  const second = parseInteger(nRaw);
  const product = exact(problem.a * problem.b);
  const factoring = problem.factoring;
  if (first === null || second === null) {
    problem.msg = { kind: 'bad', text: 'Enter two whole numbers, like 3 and -7.' };
    return;
  }
  if (first * second !== product) {
    factoring.miss++;
    problem.missed = true;
    problem.msg = {
      kind: 'bad',
      text: `${formatNumber(first)} × ${formatNumber(second)} = ${formatNumber(first * second)}, not ${formatNumber(product)}.`,
    };
    return;
  }
  if (
    factoring.pairs.some(
      (pair) =>
        (pair.first === first && pair.second === second) ||
        (pair.first === second && pair.second === first),
    )
  ) {
    problem.msg = { kind: 'bad', text: 'You already listed that pair.' };
    return;
  }
  factoring.pairs.push({ first, second });
  problem.msg = {
    kind: 'good',
    text: `Yes, ${formatNumber(first)} × ${formatNumber(second)} = ${formatNumber(product)}. Now test this pair.`,
  };
}

function checkExpand(raw) {
  const factoring = problem.factoring;
  const pair = factoring.pairs.filter((candidate) => !candidate.expanded)[0];
  if (!pair) return;
  const parsed = parseExpression(raw);
  const want = [pair.first * pair.second, pair.first + pair.second, 1];
  if (parsed.err) {
    problem.msg = { kind: 'bad', text: readErrorMessage(parsed.err) };
    return;
  }
  const equal =
    !parsed.other &&
    parsed.coefs[0] === want[0] &&
    parsed.coefs[1] === want[1] &&
    parsed.coefs[2] === want[2];
  if (equal && parsed.xTermCount > 1) {
    problem.msg = {
      kind: 'bad',
      text: "That's equal, but combine the x terms into one before you compare.",
    };
    return;
  }
  if (!equal) {
    factoring.miss++;
    problem.missed = true;
    let text = 'Not quite. Use FOIL on these two factors.';
    if (!parsed.other && parsed.coefs[2] === 1 && parsed.coefs[0] === want[0])
      text = 'The x² and the number are right. Add the Outer and Inner products again.';
    else if (!parsed.other && parsed.coefs[2] === 1 && parsed.coefs[1] === want[1])
      text = 'The x² and the x term are right. Check the Last product.';
    problem.msg = { kind: 'bad', text };
    return;
  }
  pair.expanded = true;
  problem.msg = { kind: 'good', text: 'Yes, that is what this pair gives. Does it match?' };
}

function judgePair(answer) {
  const factoring = problem.factoring;
  const sum = exact(problem.a + problem.b);
  const pair = factoring.pairs.filter((candidate) => candidate.expanded && !candidate.judged)[0];
  if (!pair) return;
  const match = pair.first + pair.second === sum;
  if ((answer === 'yes') !== match) {
    factoring.miss++;
    problem.missed = true;
    problem.msg = { kind: 'bad', text: 'Look again. Compare the x terms.' };
    return;
  }
  pair.judged = true;
  pair.match = match;
  if (match) {
    factoring.found = true;
    problem.msg = { kind: 'good', text: 'Right, it matches. That is the pair.' };
  } else
    problem.msg = {
      kind: 'info',
      text: [
        `Right, the x term is `,
        pair.first + pair.second === 0 ? 'missing' : signedTerm(pair.first + pair.second, 1),
        `, not ${sum === 0 ? 'missing' : signedTerm(sum, 1)}. Try another pair.`,
      ].join(''),
    };
}

function checkFactored(raw) {
  const cleaned = String(raw)
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[−–—]/g, '-')
    .replace(/²/g, '^2')
    .replace(/[·×*]/g, '');
  const a = problem.a;
  const b = problem.b;
  const sum = exact(a + b);
  const product = exact(a * b);
  const factoring = problem.factoring;
  let first;
  let second;
  const twoFactors = /^\(x([+-]\d+)\)\(x([+-]\d+)\)$/.exec(cleaned);
  const squared = /^\(x([+-]\d+)\)\^2$/.exec(cleaned);
  if (twoFactors) {
    first = +twoFactors[1];
    second = +twoFactors[2];
  } else if (squared) {
    first = second = +squared[1];
  } else {
    problem.msg = { kind: 'bad', text: 'Write it like (x + 2)(x - 5).' };
    return;
  }
  if ((first === a && second === b) || (first === b && second === a)) {
    finish();
    return;
  }
  if (factoring.tried.some((x) => x.norm === cleaned)) {
    problem.msg = { kind: 'bad', text: 'You already tried that one.' };
    return;
  }
  factoring.tried.push({ norm: cleaned, show: prettyTyping(raw) });
  factoring.finalMiss++;
  problem.missed = true;
  problem.lastWrong = [first * second, first + second, 1];
  let text;
  if ((first === -a && second === -b) || (first === -b && second === -a))
    text = 'Close: check the signs. Multiply your answer back out to test it.';
  else if (first * second === product)
    text = `Those multiply to ${formatNumber(product)}, but they add to ${formatNumber(first + second)}, not ${formatNumber(sum)}.`;
  else if (first + second === sum)
    text = `Those add to ${formatNumber(sum)}, but they multiply to ${formatNumber(first * second)}, not ${formatNumber(product)}.`;
  else text = 'Not quite. Multiply your answer back out to check it.';
  problem.msg = { kind: 'bad', text };
}

function factoredHtml() {
  if (problem.a === problem.b) return `(<i>x</i> ${signedNumber(problem.a)})²`;
  return `(<i>x</i> ${signedNumber(problem.a)})(<i>x</i> ${signedNumber(problem.b)})`;
}

// Set every x in a piece of maths in italics.
function italicX(text) {
  return text.replace(/x/g, '<i>x</i>');
}

// A candidate pair of numbers, written as factors and multiplied out.
function pairFactors(pair) {
  return `(x ${signedNumber(pair.first)})(x ${signedNumber(pair.second)})`;
}

function pairExpansion(pair) {
  return polynomialText([pair.first * pair.second, pair.first + pair.second, 1]);
}

// The record of pairs tested so far.
function pairsTableHtml(pairs) {
  const rows = pairs.map((pair) => {
    const verdict = pair.match ? 'Yes ✓' : 'No';
    return [
      `<tr${pair.match ? ' class="matching-pair"' : ''}><td>${formatNumber(pair.first)} and ${formatNumber(pair.second)}</td>`,
      `<td>${pair.expanded ? italicX(pairExpansion(pair)) : '…'}</td>`,
      `<td>${pair.judged ? verdict : '…'}</td></tr>`,
    ].join('');
  });
  return [
    `<table class="pairs-table"><caption class="sr-only">Pairs you have tested</caption>`,
    `<thead><tr><th scope="col">Pair</th><th scope="col">Multiplied out</th>`,
    `<th scope="col">Match?</th></tr></thead><tbody>${rows.join('')}</tbody></table>`,
  ].join('');
}

// Testing a pair, part 1: multiply its two factors out.
function expandPairFormHtml(pair) {
  return [
    `<p class="prompt">Multiply out <span class="math">${italicX(pairFactors(pair))}</span> to test`,
    ` this pair.</p><form class="answer-form" data-form="expand" autocomplete="off">`,
    `<input id="pair-expansion" type="text" aria-label="${pairFactors(pair)} multiplied out"`,
    ` autocapitalize="off" autocorrect="off" spellcheck="false">`,
    `<button type="button" class="button squared-button" tabindex="0" data-action="sq" aria-label="Insert`,
    ` squared">x²</button><button type="submit" class="button primary">Check</button></form>`,
  ].join('');
}

// Testing a pair, part 2: does the result match the original?
function judgePairHtml(pair, originalHtml) {
  return [
    `<p class="question">Does <span class="math">${italicX(pairExpansion(pair))}</span> match`,
    ` <span class="math">${originalHtml}</span>?</p>`,
    `<div class="choices" role="group" aria-label="Does it match?">`,
    `<button type="button" class="button choice" data-action="judge" data-value="yes">Yes, it matches`,
    `</button><button type="button" class="button choice" data-action="judge" data-value="no">No, try`,
    ` another pair</button></div>`,
  ].join('');
}

function pairEntryFormHtml() {
  return [
    `<form class="answer-form" data-form="pair" autocomplete="off">`,
    `<input id="pair-first" class="number-input" type="text" aria-label="First number">`,
    `<span class="math" aria-hidden="true">×</span><input id="pair-second" class="number-input" type="text"`,
    ` aria-label="Second number"><button type="submit" class="button primary">Add pair`,
    `</button></form><p class="hint">Use <code>-</code> for negatives, and remember to`,
    ` try both signs.</p>`,
  ].join('');
}

function factoredFormHtml(pairFound) {
  return [
    `<p class="prompt"${pairFound ? ' style="margin-top:0.75rem"' : ''}>`,
    pairFound ? 'Now write the factored form.' : 'Factor this expression.',
    `</p><form class="answer-form" data-form="factored" autocomplete="off">`,
    `<input id="answer" type="text" aria-label="Factored form" autocapitalize="off"`,
    ` autocorrect="off" spellcheck="false"><button type="submit" class="button`,
    ` primary">Check</button></form><p class="hint">Write it like `,
    `<code>(x + 2)(x - 5)</code>.</p>`,
  ].join('');
}

// The whole Factor-mode panel.
function factorHtml() {
  const { a, b, factoring } = problem;
  const sum = exact(a + b);
  const product = exact(a * b);
  const original = italicX(polynomialText([product, sum, 1]));
  const guided = problem.level === 1;
  const canAnswer = !guided || factoring.found;

  let html = [
    `<section class="panel"><h2 class="sr-only">Problem</h2>`,
    `<div class="expression-wrap compact">`,
    `<div class="expression" role="img" aria-label="${spokenPolynomial([product, sum, 1])}">${original}`,
    `</div></div>`,
  ].join('');
  if (problem.phase === 'done') {
    const result = `<span class="result-part">${original}</span> <span class="result-part">= ${factoredHtml()}</span>`;
    return `${html}${doneHtml(result)}</section>`;
  }

  html += '<div class="work-area">';
  if (guided) {
    html += [
      `<p class="prompt">Find two numbers that multiply to <b>${formatNumber(product)}</b> and add to`,
      ` <b>${formatNumber(sum)}</b>. List pairs that multiply to ${formatNumber(product)}, then multiply each`,
      ` pair out to test it.</p>`,
    ].join('');
    if (factoring.pairs.length) html += pairsTableHtml(factoring.pairs);
    // At most one pair is being tested at a time.
    const pairBeingTested = factoring.pairs.filter((pair) => !pair.judged)[0];
    if (pairBeingTested && !pairBeingTested.expanded) html += expandPairFormHtml(pairBeingTested);
    else if (pairBeingTested) html += judgePairHtml(pairBeingTested, original);
    else if (!factoring.found) html += pairEntryFormHtml();
  }
  if (canAnswer) html += factoredFormHtml(factoring.found);

  let showMe = '';
  if (guided && !factoring.found && factoring.miss >= 3) {
    showMe =
      '<button type="button" class="button quiet" data-action="showpair">Show me the pair</button>';
  }
  if (canAnswer && factoring.finalMiss >= 2) showMe = showMeButton('showfactored');
  html += [
    messageHtml(showMe),
    triedHtml(factoring.tried),
    problem.lastWrong ? graphView(problem.lastWrong) : '',
  ].join('');
  return `${html}</div></section>`;
}

// ======================================================================
// SPOKEN LABELS, PREDICTION QUESTIONS, AND SPECIAL-CASE NOTES
// ======================================================================
function spokenSignedNumber(number) {
  return (number < 0 ? 'minus ' : 'plus ') + spokenMagnitude(number);
}

function spokenFactors() {
  return `the quantity x ${spokenSignedNumber(problem.a)}, times the quantity x ${spokenSignedNumber(problem.b)}`;
}

function spokenPolynomial(coefs) {
  let text = '';
  for (let power = 2; power >= 0; power--) {
    if (coefs[power] === 0) continue;
    const magnitude = Math.abs(coefs[power]);
    const body =
      power === 0
        ? spokenMagnitude(magnitude)
        : (magnitude === 1 ? '' : `${spokenMagnitude(magnitude)} `) +
          (power === 2 ? 'x squared' : 'x');
    text += text
      ? (coefs[power] < 0 ? ' minus ' : ' plus ') + body
      : (coefs[power] < 0 ? 'minus ' : '') + body;
  }
  return text || '0';
}

// A number with a spaced sign, as in (x − 3): "− 3" or "+ 3".
function signedNumber(number) {
  return (number < 0 ? '− ' : '+ ') + formatMagnitude(number);
}

function signWord(number) {
  return number < 0 ? 'negative' : 'positive';
}

function rootsLabel(roots) {
  const sorted = roots.slice().sort((x, y) => x - y);
  if (sorted[0] === sorted[1]) return `x = ${formatNumber(sorted[0])} only`;
  return `x = ${formatNumber(sorted[0])} and x = ${formatNumber(sorted[1])}`;
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const swapIndex = Math.floor(Math.random() * (i + 1));
    const held = list[i];
    list[i] = list[swapIndex];
    list[swapIndex] = held;
  }
  return list;
}

function makeAxisChoices() {
  const a = problem.a;
  const b = problem.b;
  const sum = exact(a + b);
  const product = exact(a * b);
  const right = rootsLabel([-a, -b]);
  const seen = {};
  const xChoices = [{ label: right, ok: true }];
  seen[right] = 1;
  [
    [a, b],
    [product, product],
    [sum, sum],
    [-product, -product],
    [-sum, -sum],
    [product + 1, product + 1],
  ].forEach((candidate) => {
    const label = rootsLabel(candidate);
    if (!seen[label] && xChoices.length < 3) {
      seen[label] = 1;
      xChoices.push({ label, ok: false, vals: candidate });
    }
  });
  const yChoices = [{ label: `y = ${formatNumber(product)}`, ok: true }];
  const seenY = {};
  seenY[product] = 1;
  [sum, -product, a, b, -sum, product + 1].forEach((candidate) => {
    if (!seenY[candidate] && yChoices.length < 3) {
      seenY[candidate] = 1;
      yChoices.push({ label: `y = ${formatNumber(candidate)}`, ok: false, val: candidate });
    }
  });
  problem.optsX = shuffle(xChoices);
  problem.optsY = shuffle(yChoices);
}

function choiceButtonsHtml(question, list) {
  return [
    `<div class="choices" role="group" aria-label="Your prediction">`,
    list
      .map((choice, i) =>
        [
          `<button type="button" class="button choice" data-action="pred" data-question="${question}"`,
          ` data-value="${choice.v != null ? choice.v : i}"${choice.tried ? ' disabled' : ''}>${choice.label}</button>`,
        ].join(''),
      )
      .join(''),
    `</div>`,
  ].join('');
}

function predictionHtml(question) {
  if (question === 'L')
    return [
      `<p class="question"><b>Before you multiply:</b> will `,
      session.method === 'foil' ? 'the Last term' : 'this product',
      ` be positive or negative?</p>`,
      choiceButtonsHtml('L', [
        { v: 'pos', label: 'Positive' },
        { v: 'neg', label: 'Negative' },
      ]),
    ].join('');
  if (question === 'X')
    return [
      `<p class="question"><b>Before you simplify:</b> will the x term be positive, negative, or`,
      ` zero?</p>`,
      choiceButtonsHtml('X', [
        { v: 'pos', label: 'Positive' },
        { v: 'neg', label: 'Negative' },
        { v: 'zero', label: 'Zero' },
      ]),
    ].join('');
  const aboutXAxis = question === 'gx';
  return [
    `${messageHtml()}<p class="question"><b>Before you see the graph:</b> where will the curve cross`,
    ` the ${aboutXAxis ? 'x' : 'y'}-axis?</p>`,
    choiceButtonsHtml(question, aboutXAxis ? problem.optsX : problem.optsY),
    `<p class="skip-prediction"><button type="button" class="button quiet" data-action="pred"`,
    ` data-question="skip">Skip to the graph</button></p>`,
  ].join('');
}

// A prediction question was answered. question is 'L' or 'X' (the sign of a
// term), 'gx' or 'gy' (where the curve crosses an axis), or 'skip'.
function answerPrediction(question, answer) {
  if (question === 'skip') {
    problem.pred.gx = problem.pred.gy = 'done';
    problem.msg = null;
  } else if (question === 'L' || question === 'X') predictSign(question, answer);
  else predictCrossing(question, answer);
}

// Sign questions get one try, followed by the reason.
function predictSign(question, answer) {
  const { a, b } = problem;
  const sum = exact(a + b);
  const product = exact(a * b);
  problem.pred[question] = 'done';
  if (question === 'L') {
    const right = answer === (product > 0 ? 'pos' : 'neg');
    const reason = `A ${signWord(a)} times a ${signWord(b)} is ${signWord(product)}.`;
    problem.msg = {
      kind: right ? 'good' : 'bad',
      text: `${right ? 'Yes. ' : 'Not quite. '}${reason} Now multiply.`,
    };
    return;
  }
  const right = answer === (sum > 0 ? 'pos' : sum < 0 ? 'neg' : 'zero');
  const actual = sum === 0 ? 'zero' : signWord(sum);
  problem.msg = {
    kind: right ? 'good' : 'bad',
    text: right
      ? 'Good prediction. Now find the two terms that combine.'
      : `Not quite: the x term will be ${actual}. Watch for why as you combine.`,
  };
}

// Why a wrong choice for the x-axis crossings is wrong: plug one of its
// values in and show that the result is not zero.
function wrongXCrossingHint(choice) {
  const { a, b } = problem;
  const notARoot = choice.vals.filter((x) => x !== -a && x !== -b)[0];
  if (notARoot === undefined) {
    return [
      `Not quite. x = ${formatNumber(choice.vals[0])} does make it 0, but so does another value of x.`,
      ` Find both and try again.`,
    ].join('');
  }
  const first = exact(notARoot + a);
  const second = exact(notARoot + b);
  const x = formatNumber(notARoot);
  return [
    `Not quite. Try x = ${x}: (${x} ${signedNumber(a)})(${x} ${signedNumber(b)}) =`,
    ` (${formatNumber(first)})(${formatNumber(second)}) = ${formatNumber(exact(first * second))}, which is not 0. The curve`,
    ` crosses the x-axis only where y = 0. Try again.`,
  ].join('');
}

// Why a wrong choice for the y-axis crossing is wrong: show x = 0 plugged in,
// leaving the last step of arithmetic to the student.
function wrongYCrossingHint(choice) {
  const { a, b } = problem;
  const sum = exact(a + b);
  const product = exact(a * b);
  let middleTerm = '';
  if (sum) {
    const coefficient = Math.abs(sum) === 1 ? '' : `${formatMagnitude(sum)} · `;
    middleTerm = ` ${sum < 0 ? '− ' : '+ '}${coefficient}0`;
  }
  const pluggedIn = `0²${middleTerm} ${signedNumber(product)}`;
  return [
    `Not quite. On the y-axis, x = 0. Putting x = 0 into ${polynomialText([product, sum, 1])} gives`,
    ` ${pluggedIn}, which is not ${formatNumber(choice.val)}. Work it out and try again.`,
  ].join('');
}

// Axis questions can be retried: a wrong choice is crossed out with a hint.
function predictCrossing(question, choiceIndex) {
  const { a, b } = problem;
  const choices = question === 'gx' ? problem.optsX : problem.optsY;
  const choice = choices[+choiceIndex];
  if (!choice) return;
  if (!choice.ok) {
    choice.tried = true;
    const hint = question === 'gx' ? wrongXCrossingHint(choice) : wrongYCrossingHint(choice);
    problem.msg = { kind: 'bad', text: hint };
    return;
  }
  problem.pred[question] = 'done';
  let explanation;
  if (question === 'gx') {
    const when =
      a === b ? `x ${signedNumber(a)} = 0` : `x ${signedNumber(a)} = 0 or x ${signedNumber(b)} = 0`;
    explanation = [
      `The curve crosses the x-axis where y = 0. That happens when ${when},`,
      ` so at ${rootsLabel([-a, -b])}.`,
    ].join('');
  } else {
    const product = exact(a * b);
    explanation = [
      `The curve crosses the y-axis where x = 0. Putting x = 0 into`,
      ` ${polynomialText([product, exact(a + b), 1])} leaves the last term, ${formatNumber(product)}.`,
    ].join('');
  }
  problem.msg = { kind: 'good', text: `Yes. ${explanation}` };
}

function noteHtml() {
  const a = problem.a;
  const b = problem.b;
  if (a === b)
    return [
      `<p class="note"><b>Notice:</b> both factors are the same, so this is `,
      `<span class="math">(<i>x</i> ${signedNumber(a)})²</span>. The x term is twice ${asFactor(a)}, and the`,
      ` last term is ${asFactor(a)} squared. Spotting this pattern is the key to completing the`,
      ` square.</p>`,
    ].join('');
  if (a === -b && session.mode === 'factor')
    return (
      '<p class="note"><b>Notice:</b> there is no x term, so the two numbers have to cancel' +
      ' when added. An expression like <span class="math">' +
      '<i>x</i>² − <i>n</i>²</span> always factors as ' +
      '<span class="math">(<i>x</i> + <i>n</i>)(<i>x</i> − ' +
      '<i>n</i>)</span>.</p>'
    );
  if (a === -b)
    return (
      '<p class="note"><b>Notice:</b> the Outer and Inner terms cancelled, so there is no x' +
      ' term. This always happens for <span class="math">(' +
      '<i>x</i> + <i>n</i>)(<i>x</i> − <i>n</i>)</span>.</p>'
    );
  return '';
}

// ======================================================================
// AREA METHOD
// ======================================================================
function areaModelHtml(activeLetter, step) {
  const picking = problem.phase === 'pick' && problem.pred.X;
  function headerCell(id, html) {
    return [
      `<th scope="${id === 'x2' || id === 'b' ? 'col' : 'row'}"`,
      step && step.terms.indexOf(id) >= 0 ? ' class="highlighted"' : '',
      `>${html}</th>`,
    ].join('');
  }
  function productCell(letter) {
    const stepState = problem.steps[letter];
    const cellStep = stepInfo(letter);
    const value = stepState.done ? signedTerm(cellStep.coef, cellStep.pow) : '';
    const like =
      (problem.phase === 'final' || problem.phase === 'done') && (letter === 'O' || letter === 'I');
    const picked = problem.picked.indexOf(letter) >= 0;
    const classes =
      (activeLetter === letter ? 'active ' : '') +
      (stepState.done ? 'filled ' : '') +
      (like ? 'like-term ' : '') +
      (picked ? 'picked' : '');
    const inner = `<span>${italicX(value)}</span>`;
    const label = `${cellStep.left} times ${cellStep.right}${value ? `, ${value}` : ', empty'}`;
    const open = `<td data-step="${letter}" class="${classes}">`;
    if (problem.phase === 'foil')
      return [
        `${open}<button type="button" class="area-cell" data-action="step" data-letter="${letter}"`,
        ` aria-pressed="${activeLetter === letter}" aria-label="${label}">${inner}</button></td>`,
      ].join('');
    if (picking)
      return [
        `${open}<button type="button" class="area-cell" data-action="pick" data-letter="${letter}"`,
        ` aria-pressed="${picked}" aria-label="${label}">${inner}</button></td>`,
      ].join('');
    return `${open + inner}</td>`;
  }
  return [
    `<table class="area-model"><caption class="sr-only">Box model: each cell is the row label`,
    ` times the column label</caption><tr><td class="corner" aria-hidden="true">×`,
    `</td>${headerCell('x2', '<i>x</i>')}${headerCell('b', signedNumber(problem.b))}</tr>`,
    `<tr>${headerCell('x1', '<i>x</i>')}${productCell('F')}${productCell('O')}</tr>`,
    `<tr>${headerCell('a', signedNumber(problem.a))}${productCell('I')}${productCell('L')}</tr></table>`,
  ].join('');
}

// ======================================================================
// DISTRIBUTE METHOD
// Stage 'split' fills the two blanks; stage 'pieces' distributes each piece.
// ======================================================================
function distributedFactorHtml() {
  return `<span class="shared-factor">(<i>x</i> ${signedNumber(problem.a)})</span>`;
}

function distributeExpressionHtml() {
  const highlight = problem.phase === 'foil';
  return [
    `<div class="expression-wrap" id="expression-wrap"><svg id="arcs" aria-hidden="true">`,
    `<path id="arc-path"/><path id="arc-dot-path" class="arc-dots"/></svg>`,
    `<div class="expression" role="img" aria-label="${spokenFactors()}">(`,
    `<span class="term${highlight ? ' shared-factor' : ''}" data-term="blk">`,
    `<i>x</i> ${signedNumber(problem.a)}</span>)(<span class="term${highlight ? ' first-multiplier' : ''}" data-term="x2">`,
    `<i>x</i></span><span class="term${highlight ? ' second-multiplier' : ''}" data-term="b">${signedNumber(problem.b)}`,
    `</span>)</div></div>`,
  ].join('');
}

// Distribute, step 1:  = ☐(x + a) + ☐(x + a)
function splitStepHtml() {
  const { a, distribute } = problem;
  const blank = (id, colour, position) =>
    [
      `<input id="${id}" class="number-input ${colour}" type="text" aria-label="${position} blank: what`,
      ` multiplies the quantity x ${spokenSignedNumber(a)}" autocapitalize="off" autocorrect="off"`,
      ` spellcheck="false">`,
    ].join('');
  return [
    `<p class="prompt">Multiply <span class="math">${distributedFactorHtml()}</span> by each term of the other`,
    ` factor. What goes in the blanks?</p><form class="answer-form pieces split"`,
    ` data-form="split" autocomplete="off"><span class="math piece-operator">=</span>`,
    `<div class="piece-top math">${blank('blank-1', 'first-blank', 'First')}${distributedFactorHtml()}</div>`,
    `<span class="math piece-operator">+</span>`,
    `<div class="piece-top math">${blank('blank-2', 'second-blank', 'Second')}${distributedFactorHtml()}</div>`,
    `<div class="piece-check full-width"><button type="submit" class="button primary">Check</button></div>`,
    `</form><p class="hint">Use <code>-</code> for negatives.</p>`,
    messageHtml(distribute.miss >= 2 ? showMeButton('showsplit') : ''),
  ].join('');
}

// Distribute, step 2. The two pieces are 'p1' = x(x + a) and 'p2' = b(x + a).
// Each has three parts in the grid: the piece itself, its answer box (or the
// finished answer), and its Check button.

function pieceIsLocked(piece) {
  return piece === 'p2' && !problem.distribute.done.p1; // the second waits for the first
}

function pieceHtml(piece) {
  const { a, b } = problem;
  const multiplier =
    piece === 'p1'
      ? '<span class="term first-multiplier" data-piece-term="p1m"><i>x</i></span>'
      : `<span class="term second-multiplier" data-piece-term="p2m">${b < 0 ? '− ' : ''}${formatMagnitude(b)}</span>`;
  return [
    `<div class="piece-top math">${multiplier}<span class="shared-factor">(</span>`,
    `<span class="term shared-factor" data-piece-term="${piece}i1"><i>x</i></span>`,
    `<span class="term shared-factor" data-piece-term="${piece}i2">${signedNumber(a)}</span>`,
    `<span class="shared-factor">)</span></div>`,
  ].join('');
}

function pieceAnswerHtml(piece) {
  const { a, b, distribute } = problem;
  const first = piece === 'p1';
  const colour = first ? 'first-blank' : 'second-blank';
  if (distribute.done[piece]) {
    const answer = first ? polynomialText([0, a, 1]) : polynomialText([exact(a * b), b, 0]);
    return `<div class="piece-bottom"><span class="piece-answer math ${colour}">${italicX(answer)}</span></div>`;
  }
  return [
    `<div class="piece-bottom"><form class="answer-form piece-form" id="${first ? 'piece-form-1' : 'piece-form-2'}"`,
    ` data-form="piece" data-piece="${piece}" autocomplete="off">`,
    `<input id="${first ? 'piece-input-1' : 'piece-input-2'}" class="${colour}"`,
    ` type="text"${pieceIsLocked(piece) ? ' disabled' : ''} aria-label="${first ? 'x' : formatNumber(b)}`,
    ` times (x ${signedNumber(a)})" autocapitalize="off" autocorrect="off" spellcheck="false">`,
    `</form></div>`,
  ].join('');
}

function pieceCheckHtml(piece) {
  const { a, b, distribute } = problem;
  if (distribute.done[piece]) return '<span></span>';
  const first = piece === 'p1';
  return [
    `<div class="piece-check"><button type="submit" form="${first ? 'piece-form-1' : 'piece-form-2'}"`,
    ` class="button primary" aria-label="Check ${first ? 'x' : formatNumber(b)} times the`,
    ` quantity x ${spokenSignedNumber(a)}"${pieceIsLocked(piece) ? ' disabled' : ''}>Check</button></div>`,
  ].join('');
}

function piecesStepHtml() {
  const { b, distribute } = problem;
  const plus = `<span class="math piece-operator">${b > 0 ? '+' : ''}</span>`; // a negative b carries its own sign
  const equals = '<span class="math piece-operator">=</span>';
  const arrow = '<div class="piece-arrow" aria-hidden="true">↓</div>';
  const empty = '<span></span>';
  let stuckOn = '';
  if (!distribute.done.p1 && distribute.pieceMisses.p1 >= 2) stuckOn = 'p1';
  else if (!distribute.done.p2 && distribute.pieceMisses.p2 >= 2) stuckOn = 'p2';
  const showMe = stuckOn
    ? `<button type="button" class="button quiet" data-action="showpiece" data-piece="${stuckOn}">Show me</button>`
    : '';
  return [
    `<p class="prompt">Distribute each piece.</p><div class="pieces" id="pieces">`,
    `<svg id="piece-arcs" aria-hidden="true"><path id="piece-arc-path"/>`,
    `<path id="piece-arc-dot-path" class="arc-dots"/></svg>`,
    // A four-column grid: sign column, first piece, sign column, second piece.
    equals + pieceHtml('p1') + plus + pieceHtml('p2'),
    empty + arrow + empty + arrow,
    equals + pieceAnswerHtml('p1') + plus + pieceAnswerHtml('p2'),
    empty + pieceCheckHtml('p1') + empty + pieceCheckHtml('p2'),
    `</div><p class="hint">`,
    `<button type="button" class="button squared-button small" tabindex="0" data-action="sq"`,
    ` aria-label="Insert squared">x²</button> For x squared, type `,
    `<code>x^2</code> or use the button. Use <code>-</code> for negatives.</p>`,
    messageHtml(showMe),
    triedHtml(distribute.tried),
  ].join('');
}

function distributeWorkHtml() {
  const step = problem.distribute.stage === 'split' ? splitStepHtml() : piecesStepHtml();
  return `<div class="work-area tall">${step}</div>`;
}

function checkSplit(firstTyped, secondTyped) {
  const distribute = problem.distribute;
  const b = problem.b;
  const norm = function (value) {
    return String(value).toLowerCase().replace(/\s+/g, '').replace(/[−–—]/g, '-');
  };
  const first = norm(firstTyped);
  const second = norm(secondTyped);
  const isX = function (text) {
    return text === 'x' || text === '1x' || text === '+x';
  };
  if (!first || !second) {
    problem.msg = { kind: 'bad', text: 'Fill in both blanks.' };
    return;
  }
  if ((isX(first) && parseNumber(second) === b) || (isX(second) && parseNumber(first) === b)) {
    distribute.stage = 'pieces';
    distribute.tried = [];
    problem.msg = {
      kind: 'good',
      text: `Yes. The factor (x ${signedNumber(problem.a)}) multiplies each of the terms.`,
    };
    return;
  }
  distribute.miss++;
  problem.missed = true;
  const number = isX(first) ? parseNumber(second) : isX(second) ? parseNumber(first) : null;
  problem.msg = {
    kind: 'bad',
    text:
      number !== null && number === -b
        ? 'Close. Keep the sign with the number.'
        : `Not quite. The other factor is (x ${signedNumber(b)}). Its two terms go in the blanks.`,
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
  const distribute = problem.distribute;
  const a = problem.a;
  const b = problem.b;
  const first = which === 'p1';
  const parsed = parseExpression(raw);
  if (distribute.done[which] || (which === 'p2' && !distribute.done.p1)) return;
  if (parsed.err) {
    problem.msg = { kind: 'bad', text: readErrorMessage(parsed.err) };
    return;
  }
  const want = first ? [0, a, 1] : [exact(a * b), b, 0];
  if (
    !parsed.other &&
    parsed.coefs[0] === want[0] &&
    parsed.coefs[1] === want[1] &&
    parsed.coefs[2] === want[2]
  ) {
    if (!completePiece(which)) problem.msg = { kind: 'good', text: 'Yes. Now the other piece.' };
    return;
  }
  const key = `${which}:${parsed.norm}`;
  if (distribute.tried.some((x) => x.norm === key)) {
    problem.msg = { kind: 'bad', text: 'You already tried that one.' };
    return;
  }
  distribute.tried.push({ norm: key, show: prettyTyping(raw) });
  distribute.pieceMisses[which]++;
  problem.missed = true;
  const multiplier = first ? 'x' : formatNumber(b);
  const sizes =
    !parsed.other &&
    Math.abs(parsed.coefs[0]) === Math.abs(want[0]) &&
    Math.abs(parsed.coefs[1]) === Math.abs(want[1]) &&
    Math.abs(parsed.coefs[2]) === Math.abs(want[2]);
  problem.msg = {
    kind: 'bad',
    text: sizes
      ? first
        ? `Right sizes. Check the sign of x · ${asFactor(a)}.`
        : `Right sizes. Check the signs: you are multiplying by ${multiplier}.`
      : [
          `Not quite. Multiply ${multiplier} by each term inside the parentheses: ${multiplier} · x, then ${multiplier} ·`,
          ` ${asFactor(a)}.`,
        ].join(''),
  };
}

function drawPieceArcs() {
  const grid = document.getElementById('pieces');
  const path = document.getElementById('piece-arc-path');
  const dots = document.getElementById('piece-arc-dot-path');
  if (!grid || !path) return;
  const distribute = problem.distribute;
  const which =
    distribute.stage !== 'pieces'
      ? null
      : !distribute.done.p1
        ? 'p1'
        : !distribute.done.p2
          ? 'p2'
          : null;
  Array.prototype.forEach.call(grid.querySelectorAll('[data-piece-term]'), (element) => {
    element.classList.remove('outlined');
  });
  if (!which) {
    path.setAttribute('d', '');
    if (dots) dots.setAttribute('d', '');
    return;
  }
  const gridRect = grid.getBoundingClientRect();
  const find = function (suffix) {
    return grid.querySelector(`[data-piece-term="${which}${suffix}"]`);
  };
  const multiplierEl = find('m');
  let arcs = '';
  const dotPoints = [];
  if (!multiplierEl) return;
  multiplierEl.classList.add('outlined');
  const multiplierRect = multiplierEl.getBoundingClientRect();
  const fromX = multiplierRect.left + multiplierRect.width / 2 - gridRect.left;
  const topY = multiplierRect.top - 1 - gridRect.top;
  dotPoints.push([fromX, topY]);
  ['i1', 'i2'].forEach((suffix, i) => {
    const element = find(suffix);
    if (!element) return;
    element.classList.add('outlined');
    const termRect = element.getBoundingClientRect();
    const toX = termRect.left + termRect.width / 2 - gridRect.left;
    arcs += [
      `M${fromX.toFixed(1)} ${topY.toFixed(1)} Q${((fromX + toX) / 2).toFixed(1)}`,
      ` ${(topY - multiplierRect.height * (0.8 + 0.45 * i)).toFixed(1)} ${toX.toFixed(1)} ${topY.toFixed(1)}`,
    ].join('');
    dotPoints.push([toX, topY]);
  });
  const colourClass = which === 'p1' ? 'first-arc' : 'second-arc';
  path.setAttribute('d', arcs);
  path.setAttribute('class', colourClass);
  if (dots) {
    dots.setAttribute('d', dotPath(dotPoints));
    dots.setAttribute('class', `arc-dots ${colourClass}`);
  }
}

// ======================================================================
// RENDERING
// render() builds the whole work area as one HTML string, then sets focus.
// ======================================================================
function announce() {
  const live = document.getElementById('live-region');
  if (!live) return;
  let text = problem.msg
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
  if (text) {
    text = text.replace(/(\d+)\/(\d+)/g, '$1 over $2');
    setTimeout(() => {
      live.textContent = text;
    }, 60);
  }
}

function showMeButton(action) {
  return `<button type="button" class="button quiet" data-action="${action}">Show me</button>`;
}

// The method in use for this problem. Methods only apply at level 1 of Multiply.
function activeMethod() {
  return session.mode === 'foil' && problem.level === 1 ? session.method : 'none';
}

// The big (x + a)(x + b), with the two terms of the active step highlighted.
function expressionHtml(method, step) {
  const term = (id, html) => {
    const highlighted = step && step.terms.indexOf(id) >= 0;
    return `<span class="term${highlighted ? ' highlighted' : ''}" data-term="${id}">${html}</span>`;
  };
  return [
    `<div class="expression-wrap${method === 'foil' ? '' : ' compact'}" id="expression-wrap">`,
    `<svg id="arcs" aria-hidden="true"><path id="arc-path"/>`,
    `<path id="arc-dot-path" class="arc-dots"/></svg>`,
    `<div class="expression" role="img" aria-label="${spokenFactors()}">`,
    `(${term('x1', '<i>x</i>')}${term('a', signedNumber(problem.a))})`,
    `(${term('x2', '<i>x</i>')}${term('b', signedNumber(problem.b))})`,
    `</div></div>`,
  ].join('');
}

// The F, O, I, L buttons of the FOIL method.
function letterButtonsHtml(activeLetter) {
  const buttons = FOIL_ORDER.map((letter) => {
    const done = problem.steps[letter].done;
    const active = activeLetter === letter;
    return [
      `<button type="button"`,
      ` class="letter${active ? ' active' : ''}${done ? ' done' : ''}"`,
      ` data-step="${letter}" data-action="step" data-letter="${letter}" aria-pressed="${active}"`,
      ` aria-label="${letter}, ${STEP_NAMES[letter]}${done ? ', done' : ''}"`,
      problem.phase !== 'foil' ? ' disabled' : '',
      `><b>${letter}</b><span>${STEP_NAMES[letter]}</span></button>`,
    ].join('');
  });
  return `<div class="letters" role="group" aria-label="FOIL steps">${buttons.join('')}</div>`;
}

// Work area for one product in the FOIL and Area methods: the prompt, then
// either a sign prediction, the answer box, or the finished product.
function stepWorkHtml(method, activeLetter, step) {
  if (!activeLetter) {
    const anyDone = FOIL_ORDER.some((letter) => problem.steps[letter].done);
    let prompt;
    if (method === 'box') {
      prompt = anyDone
        ? 'Pick another cell.'
        : 'Tap a cell in the box, then multiply its row label by its column label.';
    } else {
      prompt = anyDone
        ? 'Pick the next letter.'
        : 'Choose <b>F</b> to multiply the First terms. <span class="keyboard-tip">On a keyboard, use the' +
          ' arrow keys to move between letters and press Enter.</span>';
    }
    return `<div class="work-area tall"><p class="prompt">${prompt}</p></div>`;
  }

  const stepState = problem.steps[activeLetter];
  const italicIfX = (text) => (text === 'x' ? '<i>x</i>' : text);
  const question = [
    method === 'box' ? '' : `<strong>${STEP_NAMES[activeLetter]}:</strong> `,
    `<span class="math">${italicIfX(step.left)} · ${italicIfX(step.right)} =</span>`,
  ].join('');

  let body;
  if (stepState.done) {
    const product = `<span class="math">${signedTerm(step.coef, step.pow)}</span>`;
    body = `<p class="prompt">${question} ${product}</p>${messageHtml()}`;
  } else if (activeLetter === 'L' && !problem.pred.L) {
    body = `<p class="prompt">${question.replace(' =</span>', '</span>')}</p>${predictionHtml('L')}`;
  } else {
    body = [
      `<p class="prompt">${question}</p>`,
      inputHtml(`${STEP_NAMES[activeLetter]} terms multiplied`, activeLetter !== 'F'),
      messageHtml(stepState.misses >= 2 ? showMeButton('show') : ''),
      triedHtml(stepState.tried),
    ].join('');
  }
  return `<div class="work-area tall">${body}</div>`;
}

// Level 2: all four products typed at once.
function fourTermsWorkHtml() {
  return [
    `<div class="work-area"><p class="prompt">Write the product as four separate terms. You'll`,
    ` combine them in the next step.</p>${inputHtml('All four products')}`,
    messageHtml(problem.fourMisses >= 2 ? showMeButton('showfour') : ''),
    `${triedHtml(problem.fourTried)}</div>`,
  ].join('');
}

// The row of four products. They become buttons while the student is
// choosing the two like terms.
function termSlotsHtml(method) {
  const order = method === 'dist' ? ['F', 'I', 'O', 'L'] : FOIL_ORDER;
  const choosing = problem.phase === 'pick' && problem.pred.X;
  const combined = problem.phase === 'final' || problem.phase === 'done';
  const slots = order.map((letter, position) => {
    const step = stepInfo(letter);
    const done = problem.steps[letter].done;
    const format = position === 0 ? signedTerm : joinedTerm;
    const value = done ? format(step.coef, step.pow) : '';
    const label = `<small>${letter}</small><span class="slot-value">${value}</span>`;
    const classes = `term-slot${done ? ' filled' : ''}`;
    if (choosing) {
      const picked = problem.picked.indexOf(letter) >= 0;
      return [
        `<button type="button" class="${classes}${picked ? ' picked' : ''}"`,
        ` data-step="${letter}" data-action="pick" data-letter="${letter}"`,
        ` aria-pressed="${picked}">${label}</button>`,
      ].join('');
    }
    const likeTerm = combined && (letter === 'O' || letter === 'I');
    return `<div class="${classes}${likeTerm ? ' like-term' : ''}" data-step="${letter}">${label}</div>`;
  });
  return [
    `<div class="term-slots${method === 'dist' ? ' unlabelled' : ''}"`,
    problem.level === 3 || method === 'box' ? ' hidden' : '',
    ` role="group" aria-label="Your four terms">${slots.join('')}</div>`,
  ].join('');
}

function pickWorkHtml(method) {
  if (!problem.pred.X) return `<div class="work-area">${predictionHtml('X')}</div>`;
  const instruction =
    method === 'box'
      ? 'Tap the two cells in the box that can be combined.'
      : 'Click the two terms that can be combined. <span class="keyboard-tip">On a keyboard, arrow keys' +
        ' move between terms and Enter selects.</span>';
  return [
    `<div class="work-area"><p class="prompt"><b>Simplify.</b> ${instruction}</p>`,
    `${messageHtml()}${triedHtml(problem.pairTried)}</div>`,
  ].join('');
}

function finalWorkHtml() {
  const triedBefore = problem.finalTried.length > 0;
  const instruction =
    problem.level === 3
      ? 'Multiply and simplify. Write the final answer.'
      : 'Now write the whole simplified expression.';
  return [
    `<div class="work-area">${triedBefore ? '' : messageHtml()}`,
    `<p class="prompt" style="margin-top:0.75rem">${instruction}</p>`,
    inputHtml('Simplified expression'),
    triedBefore ? messageHtml(problem.finalMisses >= 2 ? showMeButton('showfinal') : '') : '',
    triedHtml(problem.finalTried),
    problem.lastWrong ? graphView(problem.lastWrong) : '',
    `</div>`,
  ].join('');
}

// Second panel of Multiply mode: the four terms, then whichever of
// "choose like terms", "type the simplified answer" or "finished" applies.
function simplifyPanelHtml(method) {
  let heading = 'Your four terms';
  if (problem.level === 3) heading = 'Your answer';
  else if (method === 'box') heading = 'Simplify';

  let work = '';
  if (problem.phase === 'pick') work = pickWorkHtml(method);
  else if (problem.phase === 'final') work = finalWorkHtml();
  else if (problem.phase === 'done') {
    const { a, b } = problem;
    const expanded = italicX(polynomialText([exact(a * b), exact(a + b), 1]));
    const result = [
      `<span class="result-part">(<i>x</i> ${signedNumber(a)})(<i>x</i> ${signedNumber(b)})</span> `,
      `<span class="result-part">= ${expanded}</span>`,
    ].join('');
    work = doneHtml(result, 'Here is the simplified form.');
  }
  return `<section class="panel"><h2>${heading}</h2>${termSlotsHtml(method)}${work}</section>`;
}

function multiplyHtml() {
  const method = activeMethod();
  const activeLetter = problem.active;
  const step = activeLetter ? stepInfo(activeLetter) : null;
  const working = problem.phase === 'foil' || problem.phase === 'four';

  let html = [
    `<section class="panel${method === 'dist' ? ' distribute-method' : ''}"`,
    activeLetter ? ` data-step="${activeLetter}"` : '',
    `><h2 class="sr-only">Problem</h2>`,
  ].join('');
  html += method === 'dist' ? distributeExpressionHtml() : expressionHtml(method, step);
  if (method === 'box') html += areaModelHtml(activeLetter, step);
  if (method === 'foil') html += letterButtonsHtml(activeLetter);
  if (problem.phase === 'foil') {
    html += method === 'dist' ? distributeWorkHtml() : stepWorkHtml(method, activeLetter, step);
  }
  if (problem.phase === 'four') html += fourTermsWorkHtml();
  html += '</section>';
  if (!working) html += simplifyPanelHtml(method);
  return html;
}

// Fractions are written as plain text like 3/2 everywhere else. This turns
// each one into a stacked fraction, and reads "3 over 2" to screen readers.
// Text inside tags, <svg> and <code> is left alone.
function stackFractions(html) {
  const pattern = /(<svg[\s\S]*?<\/svg>)|(<code>[\s\S]*?<\/code>)|(<[^>]*>)|(\d+)\/(\d+)/g;
  return html.replace(pattern, (all, svg, code, tag, numerator, denominator) => {
    if (svg || code) return svg || code;
    if (tag) {
      return tag.replace(/aria-label="[^"]*"/g, (label) =>
        label.replace(/(\d+)\/(\d+)/g, '$1 over $2'),
      );
    }
    return [
      `<span class="fraction" role="img" aria-label="${numerator} over ${denominator}">`,
      `<span aria-hidden="true">${numerator}</span>`,
      `<span aria-hidden="true">${denominator}</span></span>`,
    ].join('');
  });
}

function destroyDesmos() {
  if (!desmosCalculator) return;
  try {
    desmosCalculator.destroy();
  } catch (err) {}
  desmosCalculator = null;
}

// After a redraw, put the keyboard focus where the student will work next.
function moveFocus(userAction) {
  const answerBox =
    document.getElementById('pair-expansion') ||
    document.getElementById('answer') ||
    document.getElementById('pair-first') ||
    document.getElementById('blank-1') ||
    document.getElementById(focusPiece === 'p2' ? 'piece-input-2' : 'piece-input-1') ||
    document.getElementById('piece-input-1') ||
    document.getElementById('piece-input-2');
  if (answerBox) {
    try {
      answerBox.focus({ preventScroll: true });
    } catch (err) {
      answerBox.focus();
    }
    return;
  }
  if (!userAction) return;

  const root = document.getElementById('app');
  const choice = root.querySelector('.choice:not([disabled])');
  let target = null;
  if (choice && (problem.phase !== 'done' || problem.justPred)) target = choice;
  else if (problem.phase === 'foil') {
    const next = FOIL_ORDER.filter((letter) => !problem.steps[letter].done)[0] || 'F';
    target = root.querySelector(
      `.letter[data-letter="${next}"], .area-cell[data-letter="${next}"]`,
    );
  } else if (problem.phase === 'pick') {
    target = root.querySelector(`[data-action="pick"][data-letter="${problem.lastPick || 'F'}"]`);
  } else if (problem.phase === 'done') target = document.getElementById('result');
  if (target) target.focus();
}

// Redraw the whole work area from session, options and problem.
// userAction is true when the redraw follows something the student did.
function render(userAction) {
  destroyDesmos();
  let html = statusHtml() + (session.mode === 'factor' ? factorHtml() : multiplyHtml());
  if (problem.phase !== 'done') {
    html +=
      '<p class="skip-problem"><button type="button" class="button quiet small" data-action="new">Skip' +
      ' to a new problem</button></p>';
  }
  document.getElementById('app').innerHTML = stackFractions(html);
  // Safari skips buttons when tabbing unless they are marked tabbable.
  Array.prototype.forEach.call(document.querySelectorAll('button:not([disabled])'), (button) => {
    button.tabIndex = 0;
  });
  drawArc();
  announce();
  moveFocus(userAction);
  problem.justPred = false;
  if (problem.phase === 'done') mountDesmos();
}

// ======================================================================
// GRAPHS
// graphView() draws the built-in SVG graph; the Desmos embed replaces it when Desmos loads.
// ======================================================================
// A number with a minus sign if negative: "−3/2".
function formatNumber(number) {
  return (number < 0 ? '−' : '') + formatMagnitude(number);
}

function niceTickStep(range) {
  const roughStep = range / 6;
  const magnitude = Math.pow(10, Math.floor(Math.log(roughStep) / Math.LN10));
  const fraction = roughStep / magnitude;
  return (fraction < 1.5 ? 1 : fraction < 3.5 ? 2 : fraction < 7.5 ? 5 : 10) * magnitude;
}

function equationsAsText() {
  const a = problem.a;
  const b = problem.b;
  const sum = exact(a + b);
  const product = exact(a * b);
  function plainNumber(number) {
    const fraction = toFraction(number);
    return fraction.denominator === 1
      ? `${fraction.numerator}`
      : `(${fraction.numerator}/${fraction.denominator})`;
  }
  function plainFactor(number) {
    return `(x${number < 0 ? '-' : '+'}${plainNumber(number)})`;
  }
  return [
    `y=${plainFactor(a)}${plainFactor(b)}\ny=x^2`,
    sum ? `${(sum < 0 ? '-' : '+') + (Math.abs(sum) === 1 ? '' : plainNumber(sum))}x` : '',
    `${product < 0 ? '-' : '+'}${plainNumber(product)}`,
  ].join('');
}

function pasteHint() {
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const onMac =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
  if (touch) {
    const equations = equationsAsText().split('\n');
    return [
      `Tap the graph to open Desmos, then type these two lines there: `,
      `<span class="math equation">${equations[0]}</span> and <span class="math equation">${equations[1]}</span>`,
    ].join('');
  }
  return [
    `Click the graph to copy the equations and open Desmos. In Desmos, click the first`,
    ` empty line and press the keys <kbd>${onMac ? 'command' : 'Ctrl'}</kbd> + `,
    `<kbd>v</kbd> to paste. Both curves appear.`,
  ].join('');
}

const GRAPH_WIDTH = 600;
const GRAPH_HEIGHT = 320;
const GRAPH_MARGIN = 10;

// The window that shows both x-crossings, the y-axis and the lowest point of
// the curve, with a little room around them. Used by both graphs.
function graphBounds() {
  const { a, b } = problem;
  const sum = exact(a + b);
  const curve = (x) => (x + a) * (x + b);
  const left = Math.min(-a, -b, 0) - 3;
  const right = Math.max(-a, -b, 0) + 3;
  const lowest = Math.min(curve(-sum / 2), 0);
  const highest = Math.max(curve(left), curve(right), 0);
  const padding = (highest - lowest) * 0.1;
  return { left, right, bottom: lowest - padding, top: highest + padding };
}

// The inside of the built-in SVG graph: axes, tick labels, the factored form
// as a thick band, and a thin line on top. The thin line is the simplified
// form, or the student's wrong answer when wrongCoefs = [c0, c1, c2] is given.
function graphSvgContent(wrongCoefs) {
  const { a, b } = problem;
  const sum = exact(a + b);
  const product = exact(a * b);
  const { left, right, bottom, top } = graphBounds();
  const toX = (x) =>
    GRAPH_MARGIN + ((x - left) / (right - left)) * (GRAPH_WIDTH - 2 * GRAPH_MARGIN);
  const toY = (y) =>
    GRAPH_HEIGHT -
    GRAPH_MARGIN -
    ((y - bottom) / (top - bottom)) * (GRAPH_HEIGHT - 2 * GRAPH_MARGIN);

  const factoredForm = (x) => (x + a) * (x + b);
  const thinLine = wrongCoefs
    ? (x) => wrongCoefs[2] * x * x + wrongCoefs[1] * x + wrongCoefs[0]
    : (x) => x * x + sum * x + product;
  const curvePath = (curve) => {
    let path = '';
    for (let i = 0; i <= 120; i++) {
      const x = left + ((right - left) * i) / 120;
      const y = Math.max(-2000, Math.min(2000, toY(curve(x))));
      path += `${(i ? 'L' : 'M') + toX(x).toFixed(1)} ${y.toFixed(1)}`;
    }
    return path;
  };

  const axisX = toX(0);
  const axisY = toY(0);
  const labelsBelowAxis = axisY + 20 < GRAPH_HEIGHT;
  const labelsLeftOfAxis = axisX > 40;
  let svg = [
    `<line class="axis" x1="0" x2="${GRAPH_WIDTH}" y1="${axisY}" y2="${axisY}"/>`,
    `<line class="axis" y1="0" y2="${GRAPH_HEIGHT}" x1="${axisX}" x2="${axisX}"/>`,
  ].join('');

  // Tick marks. On the finished graph, ticks that would collide with a
  // labelled crossing point are left out.
  const xStep = niceTickStep(right - left);
  for (let tick = Math.ceil(left / xStep) * xStep; tick <= right; tick += xStep) {
    if (tick === 0 || (!wrongCoefs && (tick === -a || tick === -b))) continue;
    svg += [
      `<line class="axis" x1="${toX(tick)}" x2="${toX(tick)}" y1="${axisY - 4}" y2="${axisY + 4}"/>`,
      `<text text-anchor="middle" x="${toX(tick)}" y="${axisY + (labelsBelowAxis ? 17 : -9)}">`,
      `${formatNumber(tick)}</text>`,
    ].join('');
  }
  const yStep = niceTickStep(top - bottom);
  for (let tick = Math.ceil(bottom / yStep) * yStep; tick <= top; tick += yStep) {
    if (tick === 0 || (!wrongCoefs && Math.abs(tick - product) < yStep * 0.4)) continue;
    svg += [
      `<line class="axis" y1="${toY(tick)}" y2="${toY(tick)}" x1="${axisX - 4}" x2="${axisX + 4}"/>`,
      `<text text-anchor="${labelsLeftOfAxis ? 'end' : 'start'}"`,
      ` x="${axisX + (labelsLeftOfAxis ? -8 : 8)}" y="${toY(tick) + 4}">${formatNumber(tick)}</text>`,
    ].join('');
  }

  svg += [
    `<path class="thick-band" d="${curvePath(factoredForm)}"/>`,
    `<path class="thin-line${wrongCoefs ? ' wrong' : ''}" d="${curvePath(thinLine)}"/>`,
  ].join('');
  if (wrongCoefs) return svg;

  // Mark where the curve crosses each axis.
  const roots = a === b ? [-a] : [-a, -b];
  roots.forEach((root) => {
    svg += [
      `<circle r="5" cx="${toX(root)}" cy="${axisY}"/>`,
      `<text class="point-label" text-anchor="middle" x="${toX(root)}"`,
      ` y="${axisY + (labelsBelowAxis ? 19 : -11)}">x = ${formatNumber(root)}</text>`,
    ].join('');
  });
  const labelOnRight = axisX < GRAPH_WIDTH - 90;
  svg += [
    `<circle r="5" cx="${axisX}" cy="${toY(product)}"/>`,
    `<text class="point-label" text-anchor="${labelOnRight ? 'start' : 'end'}"`,
    ` x="${axisX + (labelOnRight ? 10 : -10)}" y="${toY(product) + (product < 0 ? 16 : -8)}">`,
    `(0, ${formatNumber(product)})</text>`,
  ].join('');
  return svg;
}

// The graph section. With wrongCoefs it compares the student's wrong answer
// with the original. Without, it is the finished graph: a placeholder that
// the Desmos embed fills in, plus the built-in graph as a fallback.
function graphView(wrongCoefs) {
  const { a, b } = problem;
  const factored = italicX(`(x ${signedNumber(a)})(x ${signedNumber(b)})`);
  const thinLine = italicX(polynomialText(wrongCoefs || [exact(a * b), exact(a + b), 1]));
  const viewBox = `viewBox="0 0 ${GRAPH_WIDTH} ${GRAPH_HEIGHT}"`;
  const legend = [
    `<div class="legend"><span><i class="swatch-band"></i>`,
    `<span class="math">y = ${factored}</span></span>`,
    `<span><i class="swatch-thin${wrongCoefs ? ' wrong' : ''}"></i>`,
    `<span class="math">${wrongCoefs ? 'your answer: ' : ''}y = ${thinLine}</span>`,
    `</span></div>`,
  ].join('');

  if (wrongCoefs) {
    return [
      `<div class="graph" style="margin-top:1rem">`,
      `<h3>Your answer next to the original</h3>${legend}`,
      `<svg ${viewBox} role="img" aria-label="Graph of the original product and your answer.`,
      ` The two curves do not match.">${graphSvgContent(wrongCoefs)}</svg>`,
      `<p>If your answer equalled the original, the red line would sit on the blue band`,
      ` everywhere. Where it leaves the band, the two give different values.</p></div>`,
    ].join('');
  }

  return [
    `<div class="graph"><h3>Two ways to write it, one curve</h3>${legend}`,
    `<p class="graph-intro">The thin line sits exactly on top of the thick band, so both forms`,
    ` give the same y for every x. The marked points are where the curve crosses the`,
    ` x-axis and the y-axis. Knowing these is helpful for plotting the curve yourself.</p>`,
    // Filled in by mountDesmos() when Desmos has loaded.
    `<div id="desmos-wrap" hidden><div id="desmos-graph" role="group" aria-label="Interactive Desmos`,
    ` graph of both forms"></div><p class="graph-caption">This is a live Desmos graph. Drag to move`,
    ` it, and pinch or scroll to zoom. Open the full calculator to edit the equations or`,
    ` hear the graph.</p><p class="button-row"><button type="button" class="button quiet"`,
    ` data-action="expand" aria-expanded="false">Open the full calculator</button></p></div>`,
    // Shown until then, and whenever Desmos cannot load.
    `<div id="fallback-graph">`,
    `<a class="graph-link" href="https://www.desmos.com/calculator" target="_blank"`,
    ` rel="noopener" data-action="desmos" title="Click to copy the equations and open`,
    ` Desmos" aria-label="Graph of the factored form and the simplified form. The two`,
    ` curves overlap exactly. Activate to copy both equations and open Desmos in a new`,
    ` tab.">`,
    `<svg ${viewBox} aria-hidden="true">${graphSvgContent(null)}</svg></a>`,
    `<p class="graph-caption">${pasteHint()} <span id="copied-note"></span></p></div></div>`,
  ].join('');
}

let desmosCalculator = null;
let desmosState = 0;
let desmosWaiters = [];
const DESMOS_SRC =
  'https://www.desmos.com/api/v1.13/calculator.js?apiKey=5081d9c63e55412d91a8755cccfc58b1';
function loadDesmos(onReady) {
  if (typeof window === 'undefined') return;
  if (window.Desmos) {
    if (onReady) onReady();
    return;
  }
  if (onReady) desmosWaiters.push(onReady);
  if (desmosState) return;
  desmosState = 1;
  const script = document.createElement('script');
  script.src = DESMOS_SRC;
  script.async = true;
  script.onload = function () {
    const waiting = desmosWaiters;
    desmosWaiters = [];
    waiting.forEach((callback) => {
      callback();
    });
  };
  script.onerror = function () {
    desmosWaiters = [];
  };
  document.head.appendChild(script);
}

function desmosLatex() {
  const a = problem.a;
  const b = problem.b;
  const sum = exact(a + b);
  const product = exact(a * b);
  function signedLatex(number) {
    return (number < 0 ? '-' : '+') + latexNumber(number);
  }
  return [
    `y=\\left(x${signedLatex(a)}\\right)\\left(x${signedLatex(b)}\\right)`,
    `y=x^{2}${sum ? `${(sum < 0 ? '-' : '+') + (Math.abs(sum) === 1 ? '' : latexNumber(sum))}x` : ''}${signedLatex(product)}`,
  ];
}

function mountDesmos() {
  const graphBox = document.getElementById('desmos-graph');
  const wrap = document.getElementById('desmos-wrap');
  const fallback = document.getElementById('fallback-graph');
  if (!graphBox || !wrap || desmosCalculator) return;
  if (!window.Desmos || !window.Desmos.GraphingCalculator) {
    loadDesmos(mountDesmos);
    return;
  }
  try {
    wrap.hidden = false;
    desmosCalculator = window.Desmos.GraphingCalculator(graphBox, {
      expressions: false,
      keypad: false,
      settingsMenu: false,
      zoomButtons: true,
      border: false,
      xAxisLabel: 'x',
      yAxisLabel: 'y',
    });
    const latex = desmosLatex();
    desmosCalculator.setExpression({
      id: 'factored',
      latex: latex[0],
      color: '#2d70b3',
      lineWidth: 9,
      lineOpacity: 0.75,
    });
    desmosCalculator.setExpression({
      id: 'expanded',
      latex: latex[1],
      color: '#000000',
      lineWidth: 2,
      lineOpacity: 1,
    });
    const points = (
      problem.a === problem.b
        ? [[-problem.a, 0]]
        : [
            [-problem.a, 0],
            [-problem.b, 0],
          ]
    ).concat([[0, exact(problem.a * problem.b)]]);
    points.forEach((point, i) => {
      desmosCalculator.setExpression({
        id: `pt${i}`,
        latex: [
          `\\left(${point[0] < 0 ? '-' : ''}${latexNumber(point[0])},${point[1] < 0 ? '-' : ''}${latexNumber(point[1])}`,
          `\\right)`,
        ].join(''),
        color: '#000000',
        showLabel: true,
      });
    });
    desmosCalculator.setMathBounds(graphBounds());
    if (fallback) fallback.hidden = true;
  } catch (err) {
    wrap.hidden = true;
    if (fallback) fallback.hidden = false;
    desmosCalculator = null;
  }
}

// ======================================================================
// ARCS BETWEEN THE TERMS BEING MULTIPLIED
// Positions are measured from the live page, so these redraw on resize.
// ======================================================================
function dotPath(points) {
  return points.map((point) => `M${point[0].toFixed(1)} ${point[1].toFixed(1)} l0.01 0`).join(' ');
}

function drawArc() {
  drawPieceArcs();
  const wrap = document.getElementById('expression-wrap');
  const path = document.getElementById('arc-path');
  const dots = document.getElementById('arc-dot-path');
  if (!wrap || !path) return;
  const setDots = function (pathData, stroke) {
    if (dots) {
      dots.setAttribute('d', pathData);
      dots.style.stroke = stroke || '';
    }
  };
  const method = problem.level === 1 ? session.method : 'none';
  if (method === 'dist' && problem.phase === 'foil')
    Array.prototype.forEach.call(wrap.querySelectorAll('.term'), (element) => {
      element.classList.remove('outlined');
    });
  if (method === 'dist' && problem.phase === 'foil' && problem.distribute.stage === 'split') {
    const second = focusBlank === 'blank-2';
    const fromEl = wrap.querySelector('[data-term="blk"]');
    const toEl = wrap.querySelector(`[data-term="${second ? 'b' : 'x2'}"]`);
    fromEl.classList.add('outlined');
    toEl.classList.add('outlined');
    const wrapBox = wrap.getBoundingClientRect();
    const from = fromEl.getBoundingClientRect();
    const toRect = toEl.getBoundingClientRect();
    const fromX = from.left + from.width / 2 - wrapBox.left;
    const toX = toRect.left + toRect.width / 2 - wrapBox.left;
    const y0 = from.top - 1 - wrapBox.top;
    const arcColour = second ? 'var(--foil-outer)' : 'var(--foil-first)';
    path.style.stroke = arcColour;
    path.setAttribute(
      'd',
      [
        `M${fromX.toFixed(1)} ${y0.toFixed(1)} Q${((fromX + toX) / 2).toFixed(1)}`,
        ` ${(y0 - from.height * 0.75).toFixed(1)} ${toX.toFixed(1)} ${y0.toFixed(1)}`,
      ].join(''),
    );
    setDots(
      dotPath([
        [fromX, y0],
        [toX, y0],
      ]),
      arcColour,
    );
    return;
  }
  path.style.stroke = '';
  if (!problem.active || method !== 'foil') {
    path.setAttribute('d', '');
    setDots('');
    return;
  }
  const step = stepInfo(problem.active);
  const wrapRect = wrap.getBoundingClientRect();
  const firstRect = wrap.querySelector(`[data-term="${step.terms[0]}"]`).getBoundingClientRect();
  const secondRect = wrap.querySelector(`[data-term="${step.terms[1]}"]`).getBoundingClientRect();
  const above = step.terms[0] === 'x1';
  const firstX = firstRect.left + firstRect.width / 2 - wrapRect.left;
  const secondX = secondRect.left + secondRect.width / 2 - wrapRect.left;
  const y = (above ? firstRect.top - 1 : firstRect.bottom + 1) - wrapRect.top;
  const controlY = y + (above ? -1 : 1) * firstRect.height * 0.8;
  path.setAttribute(
    'd',
    [
      `M${firstX.toFixed(1)} ${y.toFixed(1)} Q${((firstX + secondX) / 2).toFixed(1)} ${controlY.toFixed(1)}`,
      ` ${secondX.toFixed(1)} ${y.toFixed(1)}`,
    ].join(''),
  );
  setDots(
    dotPath([
      [firstX, y],
      [secondX, y],
    ]),
  );
}

// ======================================================================
// EVENT HANDLERS AND STARTUP
// ======================================================================
// ---- Click actions --------------------------------------------------------
// Every clickable control in the work area carries data-action="name". Each
// action below receives the clicked element. The page is redrawn afterwards
// unless the action returns false (because it redrew already, or changed
// nothing that needs a redraw).

function announceLater(text) {
  const liveRegion = document.getElementById('live-region');
  if (liveRegion) setTimeout(() => (liveRegion.textContent = text), 120);
}

// The x² button: type a squared sign into the answer box being used.
function insertSquared() {
  const answerBox =
    document.getElementById('answer') ||
    document.getElementById('pair-expansion') ||
    document.getElementById(focusPiece === 'p2' ? 'piece-input-2' : 'piece-input-1') ||
    document.getElementById('piece-input-2');
  if (!answerBox) return false;
  const typed = answerBox.value;
  const start = answerBox.selectionStart == null ? typed.length : answerBox.selectionStart;
  const end = answerBox.selectionEnd == null ? start : answerBox.selectionEnd;
  const insertion = /x$/i.test(typed.slice(0, start)) ? '²' : 'x²';
  const beforeCursor = tidyTyping(typed.slice(0, start) + insertion);
  answerBox.value = tidyTyping(typed.slice(0, start) + insertion + typed.slice(end));
  answerBox.focus();
  const cursor = Math.min(beforeCursor.length, answerBox.value.length);
  answerBox.setSelectionRange(cursor, cursor);
  return false;
}

// The fallback graph is a link to Desmos: copy both equations on the way.
function copyEquationsForDesmos() {
  const report = (copied) => {
    const text = copied
      ? 'Copied.'
      : `Could not copy. Type these into Desmos: ${equationsAsText().replace('\n', '  and  ')}`;
    const note = document.getElementById('copied-note');
    const liveRegion = document.getElementById('live-region');
    if (note) note.textContent = text;
    if (liveRegion) liveRegion.textContent = text;
  };
  try {
    navigator.clipboard.writeText(equationsAsText()).then(
      () => report(true),
      () => report(false),
    );
  } catch (err) {
    report(false);
  }
  return false;
}

function toggleFullCalculator(button) {
  const expand = button.getAttribute('aria-expanded') !== 'true';
  const graphBox = document.getElementById('desmos-graph');
  button.setAttribute('aria-expanded', expand ? 'true' : 'false');
  button.textContent = expand ? 'Back to the small graph' : 'Open the full calculator';
  if (graphBox) {
    graphBox.style.height = expand ? 'min(78vh, 39rem)' : '';
    graphBox.classList.toggle('expanded', expand);
  }
  if (desmosCalculator) {
    desmosCalculator.updateSettings({ expressions: expand, keypad: expand, settingsMenu: expand });
    if (desmosCalculator.resize) desmosCalculator.resize();
  }
  return false;
}

// Switch between FOIL, Area and Distribute, keeping the same problem.
function changeMethod(button) {
  session.method = button.getAttribute('data-value');
  newProblem(true, true);
  const methodName = { foil: 'FOIL', box: 'Area', dist: 'Distribute' }[session.method];
  announceLater(`Method: ${methodName}. Same problem.`);
  const pressed = document.querySelector('.method-button[aria-pressed="true"]');
  if (pressed) pressed.focus();
  return false;
}

// "Show me" on one FOIL or Area product.
function showCurrentStep() {
  problem.steps[problem.active].done = true;
  problem.missed = true;
  const remaining = FOIL_ORDER.filter((letter) => !problem.steps[letter].done);
  if (remaining.length) {
    const next = session.method === 'box' ? 'Pick another cell.' : `Next, click ${remaining[0]}.`;
    problem.msg = { kind: 'info', text: `Here it is. ${next}` };
  } else {
    problem.phase = 'pick';
    problem.active = null;
    problem.msg = null;
  }
}

function showFourTerms() {
  problem.missed = true;
  FOIL_ORDER.forEach((letter) => (problem.steps[letter].done = true));
  problem.phase = 'final';
  problem.msg = { kind: 'info', text: 'Here are the four products. Now combine the like terms.' };
}

function showAnswer() {
  problem.missed = true;
  problem.shownFinal = true;
  finish();
}

function showDistributeBlanks() {
  problem.missed = true;
  problem.distribute.stage = 'pieces';
  problem.distribute.tried = [];
  problem.msg = {
    kind: 'info',
    text: `The factor (x ${signedNumber(problem.a)}) multiplies each of the terms.`,
  };
}

function showDistributePiece(button) {
  problem.missed = true;
  const allDone = completePiece(button.getAttribute('data-piece'));
  if (!allDone) problem.msg = { kind: 'info', text: 'Here it is. Now the other piece.' };
}

// "Show me the pair" in Factor mode: reveal the pair that works.
function showMatchingPair() {
  const { a, b, factoring } = problem;
  problem.missed = true;
  let match = factoring.pairs.filter(
    (pair) => (pair.first === a && pair.second === b) || (pair.first === b && pair.second === a),
  )[0];
  if (!match) {
    match = { first: a, second: b };
    factoring.pairs.push(match);
  }
  match.expanded = true;
  match.judged = true;
  match.match = true;
  factoring.pairs = factoring.pairs.filter((pair) => pair.judged);
  factoring.found = true;
  problem.msg = { kind: 'info', text: 'Here is the pair that works.' };
}

function bringBackTheSteps() {
  Object.assign(session[session.mode], { level: 1, clean: 0, rough: 0 });
  newProblem(true);
  return false;
}

const clickActions = {
  sq: insertSquared,
  desmos: copyEquationsForDesmos,
  expand: toggleFullCalculator,
  method: changeMethod,
  step(button) {
    problem.active = button.getAttribute('data-letter');
    problem.msg = null;
  },
  pick(button) {
    pickTerm(button.getAttribute('data-letter'));
  },
  pred(button) {
    answerPrediction(button.getAttribute('data-question'), button.getAttribute('data-value'));
    problem.justPred = true;
  },
  judge(button) {
    judgePair(button.getAttribute('data-value'));
    problem.justPred = true;
  },
  show: showCurrentStep,
  showfour: showFourTerms,
  showfinal: showAnswer,
  showfactored: showAnswer,
  showsplit: showDistributeBlanks,
  showpiece: showDistributePiece,
  showpair: showMatchingPair,
  steps: bringBackTheSteps,
  new() {
    newProblem(true);
    return false;
  },
};

function handleClick(event) {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = clickActions[button.getAttribute('data-action')];
  const redraw = action ? action(button) !== false : true;
  if (redraw) render(true);
}

// ---- Typing and keyboard --------------------------------------------------

// Arrow keys move between the buttons of a group (letters, terms, choices).
function handleArrowKeys(event) {
  const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
  const backward = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
  const current = event.target.closest
    ? event.target.closest('.letter, button.term-slot, .choice')
    : null;
  if ((!forward && !backward) || !current) return;
  const group = Array.prototype.slice.call(
    current.parentNode.querySelectorAll('button:not([disabled])'),
  );
  const offset = forward ? 1 : -1;
  const neighbour = group[(group.indexOf(current) + offset + group.length) % group.length];
  if (neighbour) {
    event.preventDefault();
    neighbour.focus();
  }
}

// As the student types, turn x^2, xx and x*x into x², keeping the cursor in place.
function tidyAnswerBox(event) {
  const answerBox = event.target;
  if (
    ['answer', 'pair-expansion', 'piece-input-1', 'piece-input-2'].indexOf(answerBox.id) < 0 ||
    event.isComposing
  )
    return;
  const typed = answerBox.value;
  const tidied = tidyTyping(typed);
  if (tidied === typed) return;
  const cursor = answerBox.selectionStart == null ? typed.length : answerBox.selectionStart;
  const beforeCursor = tidyTyping(typed.slice(0, cursor));
  answerBox.value = tidied;
  const newCursor = Math.min(beforeCursor.length, tidied.length);
  answerBox.setSelectionRange(newCursor, newCursor);
}

// The arcs in the Distribute method follow whichever box is being typed in.
function handleFocus(event) {
  const id = event.target.id;
  if (id === 'blank-1' || id === 'blank-2') {
    focusBlank = id;
    drawArc();
  }
  if (id === 'piece-input-1' || id === 'piece-input-2') {
    focusPiece = id === 'piece-input-1' ? 'p1' : 'p2';
    drawPieceArcs();
  }
}

// ---- Submitting answers ---------------------------------------------------

function fieldValue(id) {
  const field = document.getElementById(id);
  return field ? field.value : '';
}

// Redrawing clears the answer box. When the text could not be read at all,
// put it back so the student can fix it instead of retyping it.
function restoreTypedText(id, typed) {
  const field = document.getElementById(id);
  if (field) field.value = typed;
}

function couldNotBeRead(typed) {
  return problem.msg && problem.msg.kind === 'bad' && parseExpression(typed).err;
}

// With two boxes and only one filled in, Enter moves to the empty one.
function focusEmptyBox(firstId, secondId) {
  const first = document.getElementById(firstId);
  const second = document.getElementById(secondId);
  if (!first || !second) return false;
  const firstFilled = first.value.trim() !== '';
  const secondFilled = second.value.trim() !== '';
  if (firstFilled && !secondFilled) {
    second.focus();
    return true;
  }
  if (!firstFilled && secondFilled) {
    first.focus();
    return true;
  }
  return false;
}

// Forms are told apart by data-form. Anything not listed is the main answer box.
const formHandlers = {
  // Distribute, step 1: the two blanks.
  split() {
    if (focusEmptyBox('blank-1', 'blank-2')) return;
    checkSplit(fieldValue('blank-1'), fieldValue('blank-2'));
    render(true);
  },
  // Distribute, step 2: one of the two pieces.
  piece(form) {
    const piece = form.getAttribute('data-piece');
    const boxId = piece === 'p1' ? 'piece-input-1' : 'piece-input-2';
    const typed = fieldValue(boxId);
    checkPiece(typed, piece);
    render(true);
    if (couldNotBeRead(typed)) restoreTypedText(boxId, typed);
  },
  // Factor: a new pair of numbers.
  pair() {
    if (focusEmptyBox('pair-first', 'pair-second')) return;
    checkPair(fieldValue('pair-first'), fieldValue('pair-second'));
    render(true);
  },
  // Factor: a pair multiplied out.
  expand() {
    const typed = fieldValue('pair-expansion');
    checkExpand(typed);
    render(true);
    if (couldNotBeRead(typed)) restoreTypedText('pair-expansion', typed);
  },
  // Factor: the factored form.
  factored() {
    const typed = fieldValue('answer');
    checkFactored(typed);
    render(true);
    if (problem.msg && /^Write it like/.test(problem.msg.text)) restoreTypedText('answer', typed);
  },
};

function submitMainAnswer() {
  const typed = fieldValue('answer');
  if (problem.phase === 'foil') checkStep(typed);
  else if (problem.phase === 'four') checkFour(typed);
  else checkFinal(typed);
  const keepText = couldNotBeRead(typed);
  render(true);
  if (keepText) restoreTypedText('answer', typed);
}

function handleSubmit(event) {
  event.preventDefault();
  const handler = formHandlers[event.target.getAttribute('data-form')];
  if (handler) handler(event.target);
  else submitMainAnswer();
}

// ---- Controls outside the work area ---------------------------------------

function setUpOptionsPanel() {
  const optionsButton = document.getElementById('options-button');
  const optionsPanel = document.getElementById('options');
  if (optionsButton && optionsPanel) {
    optionsButton.addEventListener('click', () => {
      const open = optionsButton.getAttribute('aria-expanded') !== 'true';
      optionsButton.setAttribute('aria-expanded', open ? 'true' : 'false');
      optionsPanel.hidden = !open;
    });
  }
  const checkboxes = [
    { id: 'option-squares', option: 'squares', name: 'Perfect squares only' },
    { id: 'option-fractions', option: 'fractions', name: 'Fractions' },
  ];
  checkboxes.forEach(({ id, option, name }) => {
    const checkbox = document.getElementById(id);
    if (!checkbox) return;
    checkbox.addEventListener('change', () => {
      options[option] = !!checkbox.checked;
      newProblem(false);
      checkbox.focus(); // stay on the checkbox so the other one is easy to reach
      announceLater(`${name} ${checkbox.checked ? 'on' : 'off'}. New problem.`);
    });
  });
}

function setUpModeButtons() {
  const modeButtons = Array.prototype.slice.call(document.querySelectorAll('.mode-button'));
  modeButtons.forEach((button) => {
    button.addEventListener('click', () => {
      session.mode = button.getAttribute('data-mode');
      modeButtons.forEach((other) => {
        other.setAttribute('aria-pressed', other === button ? 'true' : 'false');
      });
      newProblem(true);
    });
  });
}

// ---- Startup --------------------------------------------------------------

if (typeof document !== 'undefined') {
  const workArea = document.getElementById('app');
  workArea.addEventListener('click', handleClick);
  workArea.addEventListener('keydown', handleArrowKeys);
  workArea.addEventListener('focusin', handleFocus);
  workArea.addEventListener('input', tidyAnswerBox);
  workArea.addEventListener('compositionend', tidyAnswerBox);
  workArea.addEventListener('submit', handleSubmit);
  setUpOptionsPanel();
  setUpModeButtons();
  window.addEventListener('resize', drawArc);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawArc);
  loadDesmos();
  newProblem(true);
}
