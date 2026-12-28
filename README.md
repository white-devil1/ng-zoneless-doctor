# ng-zoneless-doctor

[![npm](https://img.shields.io/npm/v/ng-zoneless-doctor)](https://www.npmjs.com/package/ng-zoneless-doctor) [![CI](https://github.com/white-devil1/ng-zoneless-doctor/actions/workflows/ci.yml/badge.svg)](https://github.com/white-devil1/ng-zoneless-doctor/actions/workflows/ci.yml) [![license](https://img.shields.io/npm/l/ng-zoneless-doctor)](LICENSE)

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/white-devil1/ng-zoneless-doctor/tree/main/examples/stackblitz-demo)

**Find what will break before you remove zone.js from your Angular app.**

```bash
npx ng-zoneless-doctor
```

One command. No config, no ESLint setup, no build needed. It only reads your code and never changes it.

---

## Contents

- [The problem](#the-problem)
- [Who is this for](#who-is-this-for)
- [Do I need it? (quick check)](#do-i-need-it-quick-check)
- [Which Angular versions are supported](#which-angular-versions-are-supported)
- [Quick start](#quick-start)
- [Try it online](#try-it-online)
- [Step-by-step migration guide](#step-by-step-migration-guide)
- [What it checks (all rules, with fixes)](#what-it-checks)
- [Reading the report](#reading-the-report)
- [Use it in CI](#use-it-in-ci)
- [Options](#options)
- [Do and don't](#do-and-dont)
- [Limits](#limits)
- [FAQ](#faq)
- [Contributing](#contributing)

---

## The problem

For years, Angular used a library called **zone.js** to know when to update the screen. zone.js watches every `setTimeout`, HTTP response and click, and tells Angular "something happened, check the screen".

Angular is moving away from zone.js. This is called **zoneless** change detection. It makes apps faster and smaller, and since **Angular 21 it is the default for new apps**.

When you remove zone.js from an existing app, most code keeps working. But some code **silently stops updating the screen**:

```ts
@Component({ template: `@if (loading) { <spinner /> } {{ items.length }} items` })
export class ProductsComponent {
  loading = true;
  items: Product[] = [];

  ngOnInit() {
    this.http.get<Product[]>('/api/products').subscribe((data) => {
      this.items = data;     // Without zone.js, Angular is never told about this.
      this.loading = false;  // The spinner keeps spinning. No error in the console.
    });
  }
}
```

There is no error and no warning. The bug only shows up when someone opens that screen. In a big app, that can be hundreds of places.

**ng-zoneless-doctor finds these places for you**, plus everything else that depends on zone.js: NgZone APIs, the `Zone` global, zone-only test helpers, and third-party libraries in `node_modules`. It also gives you a **readiness score from 0 to 100**, so you know how much work is left.

---

## Who is this for

| You are... | How it helps you |
|---|---|
| **A developer on an existing Angular app** that still uses zone.js | Get the exact list of files and lines to fix before you switch, instead of clicking through every screen. |
| **A tech lead or architect** planning the migration | Get a score and a count of problems in seconds. Use it to estimate the work and track progress. |
| **A team upgrading an old Angular app** (Angular 2 to 19) | See how much of your code depends on zone.js before you start upgrading, and fix it along the way. |
| **A team that already went zoneless** | Run it in CI so nobody adds zone-dependent code again. |
| **An Angular library author** | Check that your library code does not depend on zone.js, so it works in zoneless apps. |

### Who does NOT need it

- **New apps created with Angular 21 or newer.** They are zoneless from day one. (You can still run it in CI to keep them clean.)
- **Very small apps** where you can test every screen by hand in a few minutes.
- **AngularJS (1.x) apps.** AngularJS does not use zone.js. This tool does not apply.

### Can I migrate without this tool?

Yes. You can:

1. Read the [official zoneless guide](https://angular.dev/guide/zoneless).
2. Remove zone.js and click through every screen of the app, looking for things that stop updating.
3. Turn on Angular's runtime check, `provideCheckNoChangesConfig({ exhaustive: true, interval: 1000 })`, which catches some missed updates on the screens you open.

That works for small apps. In larger apps, the problem is that **the bugs are silent and only appear on screens you actually open**. This tool reads all of your code, including screens nobody remembers to test, and your libraries. Use it to find the problems first, then use the steps above to confirm.

---

## Do I need it? (quick check)

| Your situation | Do you need it? | What to do |
|---|---|---|
| New app on Angular 21+, never had zone.js | No | Optional: add it to CI with `--fail-on warning`. |
| App on Angular 20 or 21+ that still loads zone.js | **Yes** | Run it, fix the findings, then remove zone.js. |
| App on Angular 18 or 19 | **Yes** | Run it and fix the findings now. Upgrade to 20.2+ before you switch in production. |
| App on Angular 2 to 17 | **Useful** | Run it to measure the work. Upgrade first (see below), then switch. |
| Library author | **Yes** | Run it on your library's source folder. |
| AngularJS (1.x) | No | Not supported. |

---

## Which Angular versions are supported

**The tool scans projects from Angular 2 to the latest version.** It reads TypeScript source files, `angular.json`, Nx `project.json` and `package.json`. In older projects that use `.angular-cli.json` (Angular 2 to 5), it finds zone.js through the import in `polyfills.ts`. It was tested on real projects from Angular 4.3 to Angular 22.

What you can do with the results depends on your Angular version, because zoneless support was added over time:

| Angular version | Zoneless support in Angular | What the tool gives you |
|---|---|---|
| **2 to 17** | None. These versions need zone.js. | A full list of zone-dependent code, so you know the size of the work. Fix it while you upgrade. |
| **18 and 19** | Experimental: `provideExperimentalZonelessChangeDetection()` | Full report. Fine for testing, but upgrade to 20.2+ before you ship it. |
| **20** | `provideZonelessChangeDetection()`, stable from **20.2** | Full report. You can switch after fixing the findings. |
| **21 and newer** | **Default for new apps** | Full report. Remove zone.js after fixing the findings. |

The tool detects your Angular version and adjusts its advice. For example, on Angular 4 it tells you to use `markForCheck()` instead of signals, because signals do not exist there yet.

### Fixes that need a newer Angular

| Fix | Available from |
|---|---|
| `ChangeDetectorRef.markForCheck()` | All versions |
| `signal()`, `computed()` | Angular 16 |
| `afterNextRender()` | Angular 16.2 |
| `ApplicationRef.whenStable()` | Angular 19 |
| `provideZonelessChangeDetection()` | Angular 20 (stable from 20.2) |

### I am on a very old version (Angular 2, 4, 8...). Does this help?

Yes, but it is not a shortcut. You **cannot** jump straight to zoneless from Angular 4. The path is:

1. **Run the tool now.** It works on your old project and shows how much code depends on zone.js.
2. **Fix what you can now.** Adding `markForCheck()` after async changes works in every version, and makes the code correct both with and without zone.js.
3. **Upgrade Angular one major version at a time** with `ng update`, following the [official update guide](https://angular.dev/update-guide). Do not skip versions.
4. **Run the tool again** after each upgrade to see the score improve.
5. **Switch to zoneless** once you are on Angular 20.2 or newer and the score is high.

---

## Quick start

Run it in your Angular project folder (where `package.json` is):

```bash
npx ng-zoneless-doctor
```

Run `npm install` first if you have not, so the tool can also check your libraries.

Other ways to run it:

```bash
npx ng-zoneless-doctor ./apps/shop          # a folder inside a monorepo
npx ng-zoneless-doctor --format md -o report.md   # save a Markdown report
npx ng-zoneless-doctor --json > report.json       # for scripts
```

Requires **Node.js 20 or newer**. Your project does not need to build.

---

## Try it online

No install needed. [Open the demo on StackBlitz](https://stackblitz.com/github/white-devil1/ng-zoneless-doctor/tree/main/examples/stackblitz-demo): a small Angular app with common zoneless problems. The report runs when it opens. Fix something, run `npm start` again, and watch the score change.

---

## Step-by-step migration guide

### 1. Get your starting score

```bash
npx ng-zoneless-doctor
```

Write down the score. Look at the **Status** block: it shows your Angular version, whether zone.js is loaded for the app and for tests, and what zoneless support your version has.

### 2. Fix errors first (ZL001, ZL002)

Errors are code that **will** break without zone.js. For example:

```ts
// Before: never fires without zone.js
this.ngZone.onStable.pipe(take(1)).subscribe(() => this.measure());

// After (Angular 16.2+)
afterNextRender(() => this.measure(), { injector: this.injector });
```

### 3. Fix the silent bugs (ZL003)

For each finding, pick one fix:

```ts
// Option A: use a signal (Angular 16+). Best for new code.
items = signal<Product[]>([]);
this.http.get<Product[]>('/api').subscribe((data) => this.items.set(data));
// template: {{ items().length }}

// Option B: tell Angular yourself (any version).
private cdr = inject(ChangeDetectorRef);
this.http.get<Product[]>('/api').subscribe((data) => {
  this.items = data;
  this.cdr.markForCheck();
});

// Option C: let the async pipe or toSignal() handle it.
items$ = this.http.get<Product[]>('/api');      // template: {{ (items$ | async)?.length }}
items = toSignal(this.http.get<Product[]>('/api'), { initialValue: [] });
```

If a finding is a false alarm (the code is fine), mark it: `// zoneless-doctor-ignore`.

### 4. Check your libraries (ZL101, ZL102)

For each flagged library, check if a newer version supports zoneless apps. Upgrade it, or test that the part you use still works.

### 5. Update your tests (ZL004)

`fakeAsync`, `tick`, `flush`, `waitForAsync` and the old `async` helper need zone.js. Replace them:

```ts
// Before
it('loads', fakeAsync(() => {
  fixture.detectChanges();
  tick(500);
  expect(el.textContent).toContain('Done');
}));

// After (Vitest; Jest is the same with jest.useFakeTimers)
it('loads', async () => {
  vi.useFakeTimers();
  fixture.detectChanges();
  await vi.advanceTimersByTimeAsync(500);
  await fixture.whenStable();
  expect(el.textContent).toContain('Done');
  vi.useRealTimers();
});
```

### 6. Switch to zoneless

When errors are zero and the score is high:

- **Angular 21+:** remove `zone.js` from `polyfills` in `angular.json` (build and test targets), remove `provideZoneChangeDetection()` if you have it, and run `npm uninstall zone.js`.
- **Angular 20:** add `provideZonelessChangeDetection()` to your app providers, then do the same as above.
- **Angular 18 to 19:** `provideExperimentalZonelessChangeDetection()` works for trying it out. Upgrade to 20.2+ before production.
- **Angular 17 or older:** upgrade first. See [the version section](#which-angular-versions-are-supported).

### 7. Test the real app

The tool reads code; it does not run it. Open the app and use it. In development, add Angular's runtime check to catch anything that was missed:

```ts
providers: [
  provideZonelessChangeDetection(),
  provideCheckNoChangesConfig({ exhaustive: true, interval: 1000 }), // dev only
]
```

### 8. Keep it clean

Add the tool to CI (see below) so nobody brings zone-dependent code back.

---

## What it checks

| Rule | Level | What it finds | How to fix |
|---|---|---|---|
| **ZL001** | error | `NgZone.onStable`, `onMicrotaskEmpty`, `onUnstable`, `onError`, `isStable`, `hasPendingMacrotasks`, `hasPendingMicrotasks`, `NgZone.isInAngularZone()`, `NgZone.assertInAngularZone()` | `afterNextRender()` for DOM work; `ApplicationRef.whenStable()` to wait for the app; `ErrorHandler` for centralized error handling |
| **ZL002** | error | The `Zone` global: `Zone.current`, `Zone.root`, `window.Zone`. Code guarded by `typeof Zone` is skipped. | Remove it, or guard with `typeof Zone !== 'undefined'` |
| **ZL003** | warning | A component or directive field changed later (in a callback or after `await`) without telling Angular | `signal()`, or `markForCheck()` after the change |
| **ZL004** | warning | `fakeAsync`, `tick`, `flush`, `flushMicrotasks`, `waitForAsync`, `discardPeriodicTasks`, `async` in tests | Test runner fake timers + `await fixture.whenStable()` |
| **ZL005** | info | `NgZone.run()`, `runOutsideAngular()`, `runGuarded()`, `runTask()` | They do nothing without zone.js. Safe to keep; remove when convenient. |
| **ZL006** | info | `ngDoCheck` | Runs much less often without zone.js. Move logic to `computed()` or `effect()`. |
| **ZL007** | info | `provideZoneChangeDetection()` | Keeps the app on zone.js. Remove it when you switch. |
| **ZL008** | info | zone.js in polyfills (`angular.json`, Nx `project.json`) or imported in code | Remove when you switch. |
| **ZL101** | warning | A library that lists zone.js as a required dependency | Upgrade the library, or ask its maintainers |
| **ZL102** | warning | A library whose built code uses `onStable`, `onMicrotaskEmpty`, `onUnstable`, `assertInAngularZone` or the `Zone` global | Test it zoneless, check for a newer version |

**Errors** break for sure. **Warnings** probably break. **Info** is good to know and does not lower your score.

### How ZL003 decides

ZL003 finds the silent bugs. It flags `this.field = ...`, `this.field++`, `this.list.push(...)`, `this.map.set(...)` and similar changes when **all** of these are true:

- The class is a `@Component` or `@Directive`. (Services are not checked.)
- The change runs later: inside `setTimeout`, `setInterval`, `requestAnimationFrame`, `requestIdleCallback`, `queueMicrotask`, `.then()`, `.catch()`, `.finally()`, `.subscribe()`, `addEventListener`, `.on()`, an `onmessage`-style handler, or after an `await`.
- The field is not a signal (`signal`, `computed`, `input`, `model`, `toSignal`, `linkedSignal`, `resource`, `viewChild` and friends), not an injected service, and not a setter.
- The same callback does not call `markForCheck()`, `detectChanges()`, `tick()`, or `.set()` / `.update()` on a signal field. Calls to methods of the same class are followed: if `this.refresh()` calls `markForCheck()`, the change counts as handled.

Not flagged, because Angular already updates the screen after them: template event handlers like `(click)="..."`, `@HostListener`, and code that runs synchronously in `ngOnInit` or the constructor.

---

## Reading the report

```text
ng-zoneless-doctor v0.1.0
Project: shop-app  Angular 19.2.5

Status
  App change detection : zone.js
  zone.js for the app  : loaded
  zone.js for tests    : loaded
  Zoneless support     : experimental in Angular 19 (stable from 20.2)
  Files scanned        : 214
  Angular libraries    : 9 checked

ZL001 NgZone stability API  error  (1)
  src/app/chart/chart.component.ts:73:5
    NgZone.onStable never emits without zone.js.
    this.ngZone.onStable.subscribe(() => this.draw());
  Fix: Use afterNextRender() for DOM work (Angular 16.2+). To wait until the app settles, use ApplicationRef.whenStable() (Angular 19+).

ZL003 State changed in async code without notifying Angular  warning  (6)
  src/app/products/products.component.ts:29:7
    this.items is changed inside a .subscribe() callback. Without zone.js the view may not update.
    this.items = data;
  ...

Score 45/100  █████████░░░░░░░░░░░  Needs work

Next steps
  1. Fix the errors first: they break for sure without zone.js.
  2. Turn the fields from ZL003 into signals, or call markForCheck() after the change.
```

- **Status** tells you where you are now.
- Each **rule block** lists the problems (`file:line:column`), the code line, and how to fix it. Text output shows 10 per rule; add `--all` to see every one.
- **Next steps** are tailored to your Angular version.

### The score

The score starts at 100. Each finding takes points off, and each rule has a limit, so one noisy rule cannot hide the others.

| Findings | Points per finding | Most points one rule can take |
|---|---|---|
| ZL001, ZL002 (errors) | 10 | 50 |
| ZL003 | 2 | 45 |
| ZL004 | 1 | 15 |
| Library findings (ZL101, ZL102) | 5 | 25 in total |
| Info findings | 0 | 0 |

| Score | Meaning |
|---|---|
| 90 to 100 | **Ready.** Switch and test. |
| 75 to 89 | **Almost ready.** A few fixes left. |
| 45 to 74 | **Needs work.** Plan the fixes. |
| 0 to 44 | **Not ready.** Several things will break. |

---

## Use it in CI

```bash
npx ng-zoneless-doctor --fail-on warning   # fail on any error or warning
npx ng-zoneless-doctor --min-score 80      # fail if the score drops below 80
```

GitHub Actions, with the report shown on the run's summary page:

```yaml
- run: npm ci
- run: npx ng-zoneless-doctor --format md --output zoneless-report.md --min-score 80
- if: always()
  run: cat zoneless-report.md >> "$GITHUB_STEP_SUMMARY"
```

A good plan for a migration: start with `--min-score` set to your current score, and raise it as you fix things. That way the score can never go back down.

---

## Options

```text
npx ng-zoneless-doctor [path] [options]

--format <text|json|md>   Output format (default: text)
--output, -o <file>       Write the report to a file
--fail-on <level>         Exit with code 1 on: error (default), warning, none
--min-score <n>           Exit with code 1 if the score is below n
--ignore <glob>           Skip files (repeatable), e.g. --ignore "src/legacy/**"
--no-deps                 Do not scan libraries in node_modules
--include-specs           Also run the async-change check (ZL003) on spec files
--hide-info               Hide info findings in text output
--all                     Show every finding (text output shows 10 per rule)
--no-color                Plain text output
-v, --version             Print the version
-h, --help                Print help
```

Exit codes: `0` passed, `1` failed the `--fail-on` or `--min-score` check, `2` wrong arguments.

Folders skipped automatically: `node_modules`, `dist`, `.angular`, `out-tsc`, `coverage`, `.git`, `.nx` and other hidden folders.

### Ignore a finding

```ts
// zoneless-doctor-ignore
setTimeout(() => (this.loading = false));

const x = this.ngZone.onStable; // zoneless-doctor-ignore
```

Put `// zoneless-doctor-ignore-file` anywhere in a file to skip the whole file.

### Use it from code

```ts
import { scan, formatText, formatMarkdown } from 'ng-zoneless-doctor';

const result = scan('./my-app', { dependencies: true, ignore: ['src/legacy/**'] });
console.log(result.summary.score);   // 0-100
console.log(result.project.mode);    // 'zone' | 'zoneless' | 'zoneless-default' | 'unknown'
console.log(formatText(result));
```

---

## Do and don't

**Do**

- Run `npm install` before the tool, so it can check your libraries.
- Fix errors (ZL001, ZL002) before anything else.
- Review each ZL003 finding. Most are real; some are false alarms you can mark with the ignore comment.
- Test the real app after switching, with `provideCheckNoChangesConfig` on in development.
- Add it to CI after the migration.

**Don't**

- Don't remove zone.js just because the score is 100. Run the app and the tests first.
- Don't skip Angular versions when upgrading an old app. Use `ng update` one major version at a time.
- Don't silence ZL003 with ignore comments without reading the code.
- Don't use `ngZone: 'noop'` on Angular 17 or older as a shortcut. Those versions have no zoneless scheduler, so nothing updates on its own.
- Don't use it on AngularJS (1.x) apps. It does not apply.

---

## Limits

This is a static check. It reads your code; it does not run it.

- **ZL003 can flag code that works.** A `.subscribe()` on an observable that emits right away (like a `BehaviorSubject`) runs its first update synchronously, so that first update is fine. Later updates may not be. Also, a component that uses the default change detection strategy is refreshed whenever anything else triggers an update, which can hide the bug. Review each finding.
- **It cannot see every bug.** It does not follow changes made from another class (a service setting a component field) or through helpers in other files.
- **Library checks read built code.** A flagged library may still work if it only uses those APIs in rare cases.
- **Templates are not scanned.** Code in templates runs during change detection and is fine.

When the report is clean, still run your app and tests zoneless before you ship.

---

## FAQ

**Does it change my code?**
No. It only reads files and prints a report.

**Does it need internet or send my code anywhere?**
No. It runs fully on your machine.

**Does my project need to build?**
No. It reads source files directly, so it works on broken or half-upgraded projects too.

**Does it work with Nx and monorepos?**
Yes. It reads Nx `project.json` files, and it finds libraries hoisted to a parent `node_modules`. You can also point it at one app: `npx ng-zoneless-doctor apps/shop`.

**How long does it take?**
Usually under a second. A 900-file project takes about 0.7 seconds.

**Does it replace ESLint?**
No. It is a migration tool with a project score and library checks. For lint rules that keep new code zoneless-friendly, see [eslint-plugin-angular-modern](https://www.npmjs.com/package/eslint-plugin-angular-modern). They work well together.

**My score is 100 but something still does not update. Why?**
See [Limits](#limits). Turn on `provideCheckNoChangesConfig({ exhaustive: true, interval: 1000 })` in development to find it at runtime, and please open an issue with a small example so the tool can learn that case.

**Can I use it with React, Vue or other frameworks?**
No. zone.js is an Angular thing. This tool is only for Angular.

---

## Learn more

- [Angular zoneless guide](https://angular.dev/guide/zoneless)
- [Angular update guide](https://angular.dev/update-guide)

## Contributing

Found a false positive, a missed case, or have an idea for a new check? Contributions are very welcome, including your first open-source PR.

- [Report a bug or false positive](https://github.com/white-devil1/ng-zoneless-doctor/issues/new?template=bug_false_positive.yml)
- [Suggest a new rule](https://github.com/white-devil1/ng-zoneless-doctor/issues/new?template=new_rule.yml)
- [Good first issues](https://github.com/white-devil1/ng-zoneless-doctor/labels/good%20first%20issue)
- [How to contribute](CONTRIBUTING.md)

## License

MIT
