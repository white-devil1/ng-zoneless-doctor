# Changelog

## 0.1.2

- Docs: contributing guide, issue templates and pull request template.
- Docs: StackBlitz demo to try the tool in the browser.
- Docs: "Try it online" and "Contributing" sections in the README.


## 0.1.1

- README: npm version, CI and license badges.
- Published from GitHub Actions with npm provenance.

## 0.1.0

First release.

- Project status: Angular version, zone.js in polyfills and imports, zoneless provider, and what zoneless support the installed Angular version has.
- Rules ZL001 to ZL008 for app code and tests, including the old `async()` test helper from Angular 2 to 10.
- Rules ZL101 and ZL102 for libraries in node_modules. Comments and `typeof Zone` guards are ignored.
- Readiness score from 0 to 100.
- Next steps that match your Angular version (for example, markForCheck instead of signals before Angular 16).
- Text, JSON and Markdown output. `--fail-on` and `--min-score` for CI.
- Works on projects from Angular 2 to the latest version.