# Contributing to ng-zoneless-doctor

Thanks for helping! Every Angular codebase is different, so real examples from real projects make this tool better. All contributions are welcome: bug reports, false positives, rule ideas, docs and code.

New to open source? Look for issues labeled [`good first issue`](https://github.com/white-devil1/ng-zoneless-doctor/labels/good%20first%20issue). Comment on one and I'll help you get started.

## Ways to help

| You have... | Do this |
|---|---|
| A wrong finding (false positive) | Open a [bug / false positive](https://github.com/white-devil1/ng-zoneless-doctor/issues/new?template=bug_false_positive.yml) issue with a small code sample |
| A case the tool missed | Same template, and say what you expected |
| An idea for a new check | Open a [new rule idea](https://github.com/white-devil1/ng-zoneless-doctor/issues/new?template=new_rule.yml) issue |
| Time to write code | Pick an issue, comment "I'll take this", then send a PR |

A minimal code sample is the most helpful thing you can give. Remove anything private from your code first.

## Set up

You need Node.js 20 or newer and Git.

```bash
git clone https://github.com/white-devil1/ng-zoneless-doctor.git
cd ng-zoneless-doctor
npm install
npm run build
npm test
```

Try the CLI on the test app:

```bash
node dist/cli.js test/fixtures/zone-app
```

## Project layout

| Path | What is there |
|---|---|
| `src/cli.ts` | Command-line options and exit codes |
| `src/index.ts` | `scan()`: runs all checks and computes the score |
| `src/rules/meta.ts` | Rule list: ID, severity, title and fix text |
| `src/rules/source.ts` | Checks on your `.ts` files (ZL001 to ZL007) |
| `src/project.ts` | Reads `angular.json`, `project.json` and polyfills (ZL008) |
| `src/deps.ts` | Checks installed libraries (ZL101, ZL102) |
| `src/report.ts` | Text and Markdown reports |
| `test/` | Vitest tests and two fixture apps |

## Making a change

1. Create a branch from `main`:
   - `fix/...` for bug fixes
   - `feat/...` for new checks or options
   - `docs/...` for documentation
   - `test/...` for tests only
2. Make your change.
3. Add or update a test. For a source rule, add a small code sample to `test/source.test.ts`. Most tests are only a few lines.
4. Run the checks:
   ```bash
   npm run typecheck
   npm test
   ```
5. Open a pull request and fill in the template.

## Adding a new rule

1. Add the rule to `RULES` in `src/rules/meta.ts` with a clear title and fix.
2. Add the detection in the right file (`source.ts`, `project.ts` or `deps.ts`).
3. Add tests for both cases: code that should be flagged, and similar code that should not.
4. Add the rule to the rules table in `README.md`.

When in doubt, prefer missing a case over a false positive. A noisy tool gets ignored.

## Style

- TypeScript strict mode, ES modules.
- Keep messages short and plain. Say what breaks and what to do.
- No new runtime dependencies without talking about it in an issue first.

## Code of conduct

Be kind and patient. Everyone here is learning, me included.

## License

By contributing, you agree that your work is released under the [MIT License](LICENSE).
