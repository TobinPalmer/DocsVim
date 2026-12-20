# Testing DocsVim

Use Node.js 22. The committed lockfile uses pnpm 8:

```sh
npx --yes pnpm@8.15.9 install --frozen-lockfile
npx playwright install --with-deps firefox chromium
npm run test:all
```

The browser installation command installs browser binaries and Linux dependencies.
If those dependencies are already installed, `npx playwright install firefox chromium`
is sufficient. The tests run locally without Google credentials or a Google document.

| Command | Checks |
| --- | --- |
| `npm test` | Binding inventory, printable input and modes, editor outcomes, cursor lifecycle, clipboard, queues, macros, commands, and performance |
| `npm run test:watch` | Unit tests in watch mode |
| `npm run test:coverage` | Unit tests with enforced coverage thresholds and an HTML report in `coverage/index.html` |
| `npm run test:browser` | Builds the production Firefox bundle and runs keyboard/DOM integration tests in Firefox and Chromium |
| `npm run test:performance` | Latency and resource regression checks; writes `performance-results.json` |
| `npm run test:all` | Lint, type checking, coverage, both builds, and browser tests |

## Binding coverage

`tests/unit/bindings.test.js` contains independent expected operations for every leaf
of `COMMAND_MAP`. Its inventory test fails if a binding is added without an explicit
case. It checks mode and caret state as well as operations. Additional tests verify
uppercase variants, numeric counts, operator counts, pending target characters,
Escape cancellation, native arrow keys, modifiers, and dot-repeat.

`tests/unit/editor.test.js` exercises the actual parser, queue, register, and Docs
adapter together. It asserts resulting text and caret positions for movements,
word objects, line edits, replacement, find, yank/paste, undo, and rapid typing.
Only the Google editor surface and clipboard are simulated. The fixture models
selection direction and leaves the clipboard unchanged when copying an empty selection.

`tests/browser/editor.spec.js` loads the production bundle into a controlled editor
fixture and uses real keyboard input and native event constructors in Firefox and
Chromium. It checks typing, interception, mode/caret agreement, editing, macros,
font changes, cursor replacement, style overrides, and input iframe replacement.
Failed tests retain Playwright traces under `test-results/`.

This covers the bindings implemented by DocsVim. It does not claim compatibility
with every command in native Vim. For example, search, arbitrary operator/motion
combinations, Replace mode, and full Vim dot-repeat of inserted text are not implemented.
`:q` variants are recognized placeholders; they do not close the Google Docs tab.

## Performance regression checks

The performance test warms up key dispatch, then measures 5,000 normal-mode
movements with real status rendering. It reports mean, p95, p99, and maximum
latency. The regression budgets are **mean below 1 ms** and **p95 below 4 ms**.
These budgets allow for CI variability; they are not a claim of optimal performance.
The report includes its measurement scope.

Other tests require unchanged status displays to produce zero DOM mutations,
Insert text to avoid command/render work, queues to retain at most one scheduled
timer, 5,000 queued operations to retain their order, and long macro recording to
finish within a fixed budget. Clipboard retries and excessive counts are bounded.
Coverage gates require 95% lines/statements, 90% functions, and 85% branches.

## Actual Google Docs validation

The controlled fixture cannot prove that Google's private DOM, menu identifiers,
clipboard timing, or selection behavior matches the model. Browser tests inject
the production script into a page; they do not install an add-on or exercise
Firefox's extension security wrappers and permission prompts.

After loading the extension in a real browser, use a disposable document to check:

1. Escape, `i/I/a/A/o/O`, quick typing, and Escape again: logical mode, visible
   caret, and whether text is inserted must agree.
2. `h/j/k/l`, arrows, counts, `0`, `$`, `w/e/b`, `gg/G`, and `gj/gk` across lines.
3. `x`, `r`, `dd/dj/dk`, `cc/cj/ck`, `diw/daw/ciw/caw`, `p`, `u`, and `.` on
   empty lines, first/last lines, punctuation, and non-ASCII text.
4. Character and linewise Visual selection, movement, yank, delete, and Escape.
5. `f/F`, macro recording/playback, and register copy/paste after granting clipboard
   access. Retry after changing focus or denying access.
6. Font changes, another collaborator's caret, and navigating between documents
   without reloading the tab.

Run these on each supported OS/browser combination before release. The unit suite
checks emitted Mac and non-Mac modifiers; it does not replace native macOS testing.
