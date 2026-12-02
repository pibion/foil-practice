// Simulation tests for the practice page.
//
// Run with:  node tests/simulate.js
//
// There is no browser here. This script loads app.js with a minimal stand-in
// for the browser's document, then plays hundreds of random problems through
// every mode, method, level and option, answering both correctly and
// incorrectly. It stops with an error if anything throws, if the HTML the
// page builds has unbalanced tags, or if text like "undefined" or "NaN"
// reaches the screen.
//
// It checks behaviour, not appearance: layout, colours, focus, the arcs and
// the Desmos graph still need a look in a real browser.

const fs = require('fs');
const path = require('path');

// ---------------------------------------------------------------------------
// A stand-in for the browser
// ---------------------------------------------------------------------------

// The most recent HTML written into each element, keyed by element id.
const rendered = {};

function fakeElement(id) {
  return {
    id,
    value: '',
    textContent: '',
    hidden: false,
    style: {},
    classList: { add() {}, remove() {}, toggle() {} },
    set innerHTML(html) {
      rendered[id] = html;
    },
    get innerHTML() {
      return rendered[id] || '';
    },
    addEventListener() {},
    appendChild() {},
    focus() {},
    setAttribute() {},
    getAttribute() {
      return null;
    },
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, bottom: 10, width: 10, height: 10 };
    },
  };
}

// Elements the page only draws on or measures. Returning null for these makes
// the page skip arc drawing and the Desmos embed, which need a real browser.
const NOT_PRESENT = ['answer', 'expression-wrap', 'desmos-graph', 'desmos-wrap', 'fallback-graph'];
const elements = {};

globalThis.window = { addEventListener() {} };
globalThis.navigator = { platform: 'MacIntel' };
globalThis.setTimeout = () => 0;
globalThis.document = {
  head: fakeElement('head'),
  fonts: null,
  createElement: () => fakeElement('created'),
  querySelectorAll: () => [],
  getElementById(id) {
    if (NOT_PRESENT.includes(id)) return null;
    if (!elements[id]) elements[id] = fakeElement(id);
    return elements[id];
  },
};

// Load the page's script and expose the functions and state the tests use.
const appSource = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const page = eval(`${appSource}
;({
  get problem() { return problem; },
  session, options, exact,
  newProblem, render, stepInfo, signedTerm, polynomialText, answerPrediction, pickTerm,
  checkStep, checkFour, checkFinal,
  checkSplit, checkPiece,
  checkPair, checkExpand, judgePair, checkFactored,
})`);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const workArea = () => rendered.app;
const chance = (p) => Math.random() < p;

function fail(message) {
  const { a, b, phase } = page.problem;
  throw new Error(`${message} (a = ${a}, b = ${b}, phase = ${phase})`);
}

function expect(condition, message) {
  if (!condition) fail(message);
}

// Redraw the work area and check that the HTML is well formed.
function render() {
  page.render(true);
  const html = workArea();
  const tags = ['div', 'p', 'table', 'tr', 'td', 'th', 'button', 'section', 'span', 'svg', 'form'];
  for (const tag of tags) {
    const opened = (html.match(new RegExp(`<${tag}[ >]`, 'g')) || []).length;
    const closed = (html.match(new RegExp(`</${tag}>`, 'g')) || []).length;
    expect(opened === closed, `unbalanced <${tag}>: ${opened} opened, ${closed} closed`);
  }
  const bad = html.match(/.{0,40}(undefined|NaN).{0,40}/);
  expect(!bad, `bad text on screen: ${bad && bad[0]}`);
}

// The simplified answer x² + (a + b)x + ab, as the student would type it.
function simplified() {
  const { a, b } = page.problem;
  return page.polynomialText([page.exact(a * b), page.exact(a + b), 1]);
}

function resetLevel(mode, level) {
  Object.assign(page.session[mode], { level, clean: 0, rough: 0 });
}

// Answer the two "where does it cross the axis" questions, first wrongly and
// then correctly, and check that the graph and the New problem button appear
// only afterwards.
function answerAxisQuestionsAndSeeGraph() {
  const problem = page.problem;
  expect(problem.phase === 'done', 'problem should be finished');
  render();
  expect(/Before you see the graph/.test(workArea()), 'axis question missing');
  expect(!/data-action="new"/.test(workArea()), 'New problem shown before the graph');
  for (const question of ['gx', 'gy']) {
    const choices = question === 'gx' ? problem.optsX : problem.optsY;
    page.answerPrediction(question, String(choices.findIndex((c) => !c.ok)));
    render();
    expect(!problem.pred[question], `${question}: a wrong choice should allow a retry`);
    expect(/Not quite/.test(problem.msg.text), `${question}: wrong choice needs feedback`);
    expect(/disabled/.test(workArea()), `${question}: wrong choice should be crossed out`);
    page.answerPrediction(question, String(choices.findIndex((c) => c.ok)));
    render();
  }
  expect(/class="graph"/.test(workArea()), 'graph missing');
  expect(/data-action="new"/.test(workArea()), 'New problem button missing');
}

function answerSignPredictionIfAsked(question, answer) {
  if (page.problem.pred[question]) return;
  page.answerPrediction(question, answer);
  render();
}

function combineLikeTermsAndFinish(clean) {
  const problem = page.problem;
  expect(problem.phase === 'pick', 'should be choosing like terms');
  answerSignPredictionIfAsked('X', 'zero');
  if (!clean) {
    page.pickTerm('F');
    page.pickTerm('L'); // not like terms: should be rejected, and counts as a miss
    render();
  }
  page.pickTerm('O');
  page.pickTerm('I');
  render();
  expect(problem.phase === 'final', 'should be typing the simplified answer');
  page.checkFinal(simplified());
}

// ---------------------------------------------------------------------------
// Multiply mode, FOIL method, levels 1 to 3
// ---------------------------------------------------------------------------

function playMultiply(clean) {
  page.newProblem(true);
  const problem = page.problem;
  const { a, b } = problem;
  render();

  if (problem.level === 1) {
    expect(/class="letter/.test(workArea()), 'level 1 should show the FOIL letters');
    for (const letter of ['F', 'O', 'I', 'L']) {
      problem.active = letter;
      problem.msg = null;
      render();
      if (letter === 'L') answerSignPredictionIfAsked('L', 'pos');
      if (!clean && letter === 'F') {
        page.checkStep('x'); // wrong: the First product is x²
        render();
      }
      const step = page.stepInfo(letter);
      page.checkStep(page.signedTerm(step.coef, step.pow));
      render();
    }
    combineLikeTermsAndFinish(clean);
  } else if (problem.level === 2) {
    expect(problem.phase === 'four', 'level 2 should ask for all four terms');
    expect(!/class="letter/.test(workArea()), 'level 2 should hide the letters');
    if (!clean) {
      page.checkFour('x^2+1');
      render();
    }
    page.checkFour(`x^2+${b}x+${a}x+${page.exact(a * b)}`);
    render();
    // A perfect square or difference of squares can be accepted as already simplified.
    if (problem.phase === 'final') page.checkFinal(simplified());
  } else {
    expect(problem.phase === 'final', 'level 3 should go straight to the final answer');
    if (!clean) {
      page.checkFinal('x^2+1');
      render();
    }
    page.checkFinal(simplified());
  }
  answerAxisQuestionsAndSeeGraph();
}

// ---------------------------------------------------------------------------
// Multiply mode, Area and Distribute methods (level 1 only)
// ---------------------------------------------------------------------------

function playMethod(method, clean) {
  resetLevel('foil', 1);
  page.session.method = method;
  page.newProblem(true);
  const problem = page.problem;
  const { a, b } = problem;
  render();
  expect(!/class="letter/.test(workArea()), `${method}: FOIL letters should be hidden`);

  if (method === 'box') {
    expect(/class="area-cell"/.test(workArea()), 'area model cells missing');
    for (const cell of ['L', 'F', 'I', 'O']) {
      problem.active = cell;
      problem.msg = null;
      render();
      if (cell === 'L' && !problem.pred.L) {
        expect(/this product/.test(workArea()), 'area method should not mention FOIL names');
        answerSignPredictionIfAsked('L', 'pos');
      }
      if (!clean && cell === 'F') {
        page.checkStep('x');
        render();
      }
      const step = page.stepInfo(cell);
      page.checkStep(page.signedTerm(step.coef, step.pow));
      render();
    }
    expect(problem.phase === 'pick', 'area: should be choosing like terms');
    answerSignPredictionIfAsked('X', 'zero');
    expect(/Tap the two cells/.test(workArea()), 'area: like terms are picked in the box');
    if (!clean) {
      page.pickTerm('F');
      page.pickTerm('O'); // not like terms
      render();
    }
    page.pickTerm('O');
    page.pickTerm('I');
    render();
    expect(problem.phase === 'final', 'area: should be typing the simplified answer');
    page.checkFinal(simplified());
  } else {
    // Step 1: fill the two blanks in  = ☐(x + a) + ☐(x + a)
    expect(/data-form="split"/.test(workArea()), 'distribute: blanks missing');
    page.checkSplit('', '');
    render();
    if (!clean) {
      page.checkSplit('x', String(-b)); // wrong sign
      render();
      page.checkSplit('3', '4');
      render();
    }
    page.checkSplit(chance(0.5) ? 'x' : '1x', (b > 0 && chance(0.5) ? '+' : '') + b);
    render();
    expect(problem.distribute.stage === 'pieces', 'distribute: blanks should be accepted');

    // Step 2: distribute each piece, first x(x + a), then b(x + a)
    const firstPiece = page.polynomialText([0, a, 1]);
    const secondPiece = page.polynomialText([page.exact(a * b), b, 0]);
    page.checkPiece(secondPiece, 'p2');
    expect(!problem.distribute.done.p2, 'distribute: second piece should be locked at first');
    expect(
      /id="piece-input-2"[^>]*disabled/.test(workArea()),
      'distribute: second box should be disabled',
    );
    for (const [piece, right, wrongSigns] of [
      ['p1', firstPiece, page.polynomialText([0, -a, 1])],
      ['p2', secondPiece, page.polynomialText([page.exact(-a * b), b, 0])],
    ]) {
      if (!clean) {
        page.checkPiece('x^2+99', piece);
        render();
        page.checkPiece(wrongSigns, piece);
        render();
        expect(/data-action="showpiece"/.test(workArea()), 'distribute: Show me should appear');
      }
      page.checkPiece(right, piece);
      render();
      expect(problem.distribute.done[piece], `distribute: ${piece} should be accepted`);
    }
    combineLikeTermsAndFinish(clean);
  }
  answerAxisQuestionsAndSeeGraph();
}

// ---------------------------------------------------------------------------
// Factor mode, levels 1 and 2
// ---------------------------------------------------------------------------

function playFactor(clean) {
  page.newProblem(true);
  const problem = page.problem;
  const { a, b } = problem;
  const factoring = problem.factoring;
  render();

  if (problem.level === 1) {
    expect(problem.phase === 'pairs', 'factor level 1 should list pairs');
    page.checkPair('zz', '1'); // not numbers
    render();
    if (!clean) {
      page.checkPair(String(a), String(b + 1)); // wrong product
      render();
    }
    page.checkPair(String(a), String(b));
    render();
    expect(/id="pair-expansion"/.test(workArea()), 'factor: should ask to multiply the pair out');
    page.checkPair(String(b), String(a)); // same pair again: ignored
    if (!clean) {
      page.checkExpand('x^2+1');
      render();
    }
    page.checkExpand(simplified());
    render();
    expect(/data-action="judge"/.test(workArea()), 'factor: should ask whether it matches');
    if (!clean) {
      page.judgePair('no'); // wrong: it does match
      render();
    }
    page.judgePair('yes');
    render();
    expect(factoring.found, 'factor: the matching pair should be recognised');
  } else {
    expect(problem.phase === 'ffinal', 'factor level 2 should skip the pair table');
    expect(!/data-form="pair"/.test(workArea()), 'factor level 2 should not show pair entry');
  }

  expect(/data-form="factored"/.test(workArea()), 'factor: answer box missing');
  page.checkFactored('x+3'); // unreadable format
  render();
  if (!clean) {
    page.checkFactored(`(x+${a + 50})(x-${Math.abs(b) + 50})`);
    render();
    expect(/Your answer next to the original/.test(workArea()), 'factor: comparison graph missing');
  }
  const signed = (n) => (n < 0 ? '-' : '+') + Math.abs(n);
  const asSquare = a === b && chance(0.5);
  page.checkFactored(asSquare ? `(x${signed(a)})^2` : `( x ${signed(b)} ) (x${signed(a)})`);
  answerAxisQuestionsAndSeeGraph();
}

// ---------------------------------------------------------------------------
// The test run
// ---------------------------------------------------------------------------

function section(name, body) {
  body();
  console.log(`ok  ${name}`);
}

section('levels rise after three clean problems and fall after two with misses', () => {
  const levels = [];
  for (let i = 0; i < 7; i++) {
    playMultiply(true);
    levels.push(page.session.foil.level);
  }
  for (let i = 0; i < 5; i++) {
    playMultiply(false);
    levels.push(page.session.foil.level);
  }
  const expected = '1 1 2 2 2 3 3 3 2 2 1 1';
  if (levels.join(' ') !== expected) throw new Error(`levels were ${levels.join(' ')}`);
});

section('Multiply with FOIL: 300 random problems across all levels', () => {
  for (let i = 0; i < 300; i++) playMultiply(chance(0.7));
});

section('Factor: 300 random problems across both levels', () => {
  page.session.mode = 'factor';
  const levels = [];
  for (let i = 0; i < 4; i++) {
    playFactor(true);
    levels.push(page.session.factor.level);
  }
  if (levels.join(' ') !== '1 1 2 2') throw new Error(`factor levels were ${levels.join(' ')}`);
  for (let i = 0; i < 300; i++) playFactor(chance(0.6));
});

section('Factor: a wrong pair is rejected and the right one is found', () => {
  resetLevel('factor', 1);
  page.newProblem(true);
  const problem = page.problem;
  problem.a = -3;
  problem.b = 7;
  page.checkPair('1', '-21');
  page.checkExpand('x^2-20x-21');
  page.judgePair('no');
  page.checkPair('3', '−7'); // typed with a real minus sign
  page.checkExpand('x²−4x−21');
  page.judgePair('no');
  expect(!problem.factoring.found, 'no pair should match yet');
  page.checkPair('-3', '7');
  page.checkExpand('x^2+7x-3x-21'); // equal but not combined: should be refused
  expect(/combine the x terms/.test(problem.msg.text), 'uncombined expansion should be refused');
  page.checkExpand('x^2+4x-21');
  page.judgePair('yes');
  expect(problem.factoring.found, 'the pair −3 and 7 should match');
  page.checkFactored('(x+3)(x-7)');
  expect(/check the signs/.test(problem.msg.text), 'flipped signs should get a specific hint');
  page.checkFactored('(x-3)(x+7)');
  expect(problem.phase === 'done', 'correct factoring should finish the problem');
});

section('Area and Distribute methods: 250 random problems each', () => {
  page.session.mode = 'foil';
  for (let i = 0; i < 250; i++) {
    playMethod('box', chance(0.6));
    playMethod('dist', chance(0.6));
  }
});

section('Option: perfect squares only, with numbers above 12', () => {
  page.session.mode = 'foil';
  page.session.method = 'foil';
  page.options.squares = true;
  let largest = 0;
  for (let i = 0; i < 260; i++) {
    resetLevel('foil', 1 + (i % 3));
    page.newProblem(true);
    const { a, b } = page.problem;
    expect(a === b && Math.abs(a) <= 25, 'squares option should give (x + a)(x + a), |a| ≤ 25');
    largest = Math.max(largest, Math.abs(a));
  }
  if (largest <= 12) throw new Error('squares never went above 12');
  page.options.squares = false;
});

section('Option: fractions, through every method and level', () => {
  page.options.fractions = true;
  let withFractions = 0;
  for (let i = 0; i < 300; i++) {
    const clean = chance(0.6);
    page.session.method = 'foil';
    resetLevel('foil', 1);
    playMultiply(clean);
    if (!Number.isInteger(page.problem.a) || !Number.isInteger(page.problem.b)) withFractions++;
    playMethod('box', clean);
    playMethod('dist', clean);
    resetLevel('foil', 2);
    page.session.method = 'foil';
    playMultiply(clean);
    resetLevel('foil', 3);
    playMultiply(clean);
  }
  if (withFractions < 200) throw new Error(`only ${withFractions} of 300 problems had fractions`);

  page.options.squares = true;
  for (let i = 0; i < 100; i++) {
    playMethod('dist', true);
    expect(page.problem.a === page.problem.b, 'fractions + squares should give a square');
  }
  page.options.squares = false;

  page.session.mode = 'factor';
  for (let i = 0; i < 50; i++) {
    resetLevel('factor', 1);
    page.newProblem(true);
    const { a, b } = page.problem;
    expect(Number.isInteger(a) && Number.isInteger(b), 'Factor mode should stay whole-number');
  }
  page.session.mode = 'foil';
});

section('Fractions can be typed several ways', () => {
  page.session.method = 'foil';
  resetLevel('foil', 1);
  page.newProblem(true);
  const problem = page.problem;
  problem.a = page.exact(-3 / 2);
  problem.b = page.exact(2 / 3);
  problem.active = 'O'; // Outer product is x · 2/3
  for (const [typed, accepted] of [
    ['2/3x', true],
    ['2x/3', true],
    ['(2/3)x', true],
    ['0.6667x', true],
    ['x2/3', false],
    ['2/3', false],
  ]) {
    problem.steps.O.done = false;
    page.checkStep(typed);
    expect(
      problem.steps.O.done === accepted,
      `"${typed}" should be ${accepted ? 'accepted' : 'refused'}`,
    );
  }
  render();
  expect(/aria-label="[^"]*3 over 2/.test(workArea()), 'fractions should have a spoken form');
  expect(/class="fraction"/.test(workArea()), 'fractions should be drawn stacked');
});

console.log('all ok');
