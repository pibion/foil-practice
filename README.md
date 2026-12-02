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

Everything is in `index.html`. There is no build step and no server: open the file in a browser, or host it on any static site.

The final graph uses the Desmos API. If you host your own copy, request your own API key from Desmos and replace the one in `index.html`. Without Desmos, the page falls back to a built-in static graph.

## Development

The page's markup, styles, and script are all in `index.html`. The script starts with an overview comment describing the state objects and the phases a problem moves through, and is divided into labelled sections.

To check a change, run the simulation tests (Node.js, no dependencies):

```
node tests/simulate.js
```

They play hundreds of random problems through every mode, method, level, and option, and fail if anything breaks. They test behaviour, not appearance, so layout changes still need a look in a browser.

## License

MIT. See [LICENSE](LICENSE).
