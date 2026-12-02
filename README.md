# Multiply and Factor Practice

**Try it: https://pibion.github.io/foil-practice/**

A one-page practice tool for multiplying binomials of the form (x + a)(x + b) and factoring them back, where a and b are random integers from ±1 to ±12.

## How it works

1. **FOIL, one letter at a time.** Choose F, O, I, or L. The two pieces being multiplied are highlighted, and you type their product and check it.
2. **Simplify.** Once all four terms are filled in, pick the two that can be combined, then write the full simplified expression.
3. **See that they match.** A graph shows the factored form and the simplified form as the same curve. The graph is a live [Desmos](https://www.desmos.com/) graph that can be dragged, zoomed, and opened into the full calculator. If the simplified answer is wrong, the graph shows where the two differ.

Some problems are perfect squares or differences of squares, with a note pointing out the pattern. Quick prediction questions (the sign of a term, where the curve crosses the axes) come before some steps.

Wrong answers get a short nudge and are kept in an "already tried" list. A "Show me" button appears after two misses.

## Three methods

At the first level, a picker switches between three ways of organizing the same four products:

- **FOIL:** choose First, Outer, Inner, or Last and multiply the highlighted pair.
- **Area:** fill in a 2×2 area model, one cell at a time, then pick the two cells that combine.
- **Distribute:** split the product into two pieces, such as x(x − 3) + 7(x − 3), then distribute each piece.

## Factor mode

Switch to **Factor** to go the other way. Given something like x² + 4x − 21, list pairs of numbers that multiply to the constant term, multiply each pair out with FOIL to test it, and write the factored form once a pair matches.

## Levels

The steps fade as you improve. Three clean problems in a row move you up a level: from guided steps, to writing all four products at once, to writing the simplified answer directly. Two problems in a row with misses bring back more steps, and a "Bring back the steps" button returns to guided mode at any time. Levels reset when the page is closed.

## Options

An Options button next to the title opens two choices:

- **Perfect squares only:** every problem is a perfect square such as (x + 17)². Useful practice for completing the square.
- **Include fractions:** factors such as (x + 1/2)(x − 3/4), with denominators from 2 to 5. Multiply mode only, for now.

## Typing answers

- For x squared, type `x^2`, `xx`, or `x*x` (each turns into x² as you type), or use the x² button.
- `x2` is not read as x squared, because it could also mean 2 times x. The page asks which you meant.
- Use `-` for negatives.
- Type fractions like `3/4`, and `3/4x` or `3x/4` for three-quarters of x.
- It's more polite to put the number in front of the variable: write `7x`, not `x*7`.

## Keyboard use

Arrow keys move between the FOIL letters and between the terms; Enter selects. Enter in an answer box checks the answer.

## Running it yourself

There is no build step and no server. Keep `index.html`, `style.css`, and `app.js` together, then open `index.html` in a browser or host the three files on any static site.

The final graph uses the Desmos API. If you host your own copy, request your own API key from Desmos and replace the one in `app.js`. Without Desmos, the page falls back to a built-in static graph.

## Development

There is no build step. The page is three files:

- `index.html`: the markup.
- `style.css`: the styles, in labelled sections.
- `app.js`: the script. It starts with an overview of the state objects and the phases a problem moves through, and is divided into labelled sections.

Two test scripts check a change:

```
node tests/simulate.js
```

plays hundreds of random problems through every mode, method, level, and option by calling the page's functions directly. It needs only Node.js.

```
npm install --no-save jsdom
node tests/events.js
```

loads the real page into a simulated browser and works through a problem in each mode and method by clicking, typing, and submitting forms.

Both test behaviour, not appearance, so layout changes still need a look in a browser. The code is formatted with [Prettier](https://prettier.io/) using the settings in `.prettierrc`:

```
npx prettier --write app.js style.css tests
```

### Naming conventions

The code follows the usual web conventions. There is no single official guide for HTML, CSS, and JavaScript the way PEP 8 is for Python, so these are written down here.

| Where | Convention | Example |
| --- | --- | --- |
| JavaScript variables, functions, object fields | `camelCase` | `parseExpression`, `problem.lastWrong` |
| JavaScript constants that never change | `UPPER_SNAKE_CASE` | `FOIL_ORDER`, `GRAPH_WIDTH` |
| CSS classes, HTML ids, `data-` attributes | lowercase, words joined with hyphens | `term-slot`, `piece-input-1`, `data-action` |
| CSS custom properties | `--lowercase-with-hyphens` | `--foil-first`, `--step-color` |
| File names | lowercase | `app.js`, `style.css` |

A few patterns within those:

- Functions that build a piece of the page end in `Html` (`areaModelHtml`), functions that judge an answer start with `check` (`checkFinal`), and functions that respond to browser events start with `handle` (`handleClick`).
- Names are spelled out. The exceptions are the ones that match the mathematics: `a` and `b` are the two numbers in (x + a)(x + b), `x` and `y` are graph coordinates, and `F`, `O`, `I`, `L` are the FOIL letters.
- The same class, id, or `data-` name is used in all three files, so searching for a name finds its markup, its styles, and the script that uses it.

## Feedback

Comments, questions, and requests are welcome through [this short form](https://docs.google.com/forms/d/e/1FAIpQLSdWyAuE_OUqO-ik8iRC3Hrxw1mv-UxAwLjFaCfVh4KtE-hihw/viewform), which is also linked at the bottom of the page and needs no account. [GitHub issues](https://github.com/pibion/foil-practice/issues) work too.

## License

MIT. See [LICENSE](LICENSE).
