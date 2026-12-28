import { describe, expect, it } from 'vitest';
import { scanSource } from '../src/rules/source.js';

const run = (code: string, isSpec = false) =>
  scanSource('/x/a.ts', 'a.ts', code, { isSpec }).findings.map((f) => `${f.ruleId}:${f.line}`);

const component = (body: string, fields = '') => `
import { Component, NgZone, signal, inject, ChangeDetectorRef } from '@angular/core';
@Component({ selector: 'x', template: '' })
export class X {
  ${fields}
  ${body}
}`;

describe('ZL003 async changes', () => {
  it('flags field changes in setInterval and requestAnimationFrame', () => {
    const code = component(
      `start() { setInterval(() => this.n++, 1000); requestAnimationFrame(() => { this.w = 2; }); }`,
      'n = 0; w = 1;',
    );
    expect(run(code)).toEqual(['ZL003:6', 'ZL003:6']);
  });

  it('flags .then() and window.setTimeout', () => {
    const code = component(
      `start() { fetch('/').then(() => { this.a = 1; }); window.setTimeout(() => { this.b = 1; }); }`,
      'a = 0; b = 0;',
    );
    expect(run(code)).toHaveLength(2);
  });

  it('flags for-await loops', () => {
    const code = component(`async read(s: any) { for await (const x of s) { this.last = x; } }`, 'last: any;');
    expect(run(code)).toEqual(['ZL003:6']);
  });

  it('flags Map and Set mutations only for Map/Set fields', () => {
    const code = component(
      `start() { setTimeout(() => { this.m.set('a', 1); this.s.add(1); this.o.set(1); }); }`,
      'm = new Map<string, number>(); s = new Set<number>(); o: any = {};',
    );
    expect(run(code)).toHaveLength(2);
  });

  it('flags nested property writes', () => {
    const code = component(`start() { setTimeout(() => { this.user.name = 'x'; }); }`, 'user = { name: "" };');
    expect(run(code)).toHaveLength(1);
  });

  it('reports one finding per field per callback', () => {
    const code = component(`start() { setTimeout(() => { this.a = 1; this.a = 2; this.a++; }); }`, 'a = 0;');
    expect(run(code)).toHaveLength(1);
  });

  it('ignores signals, typed signals, inputs and models', () => {
    const code = component(
      `start() { setTimeout(() => { this.a.set(1); this.b.set(2); this.c.update(v => v); }); }`,
      'a = signal(0); b!: WritableSignal<number>; c = model(0); d = input.required<string>();',
    );
    expect(run(code)).toEqual([]);
  });

  it('ignores code that calls markForCheck, detectChanges or sets a signal', () => {
    const code = component(
      `start() {
        setTimeout(() => { this.a = 1; this.cdr.markForCheck(); });
        setTimeout(() => { this.a = 2; this.cdr.detectChanges(); });
        setTimeout(() => { this.a = 3; this.s.set(1); });
      }`,
      'a = 0; s = signal(0); cdr = inject(ChangeDetectorRef);',
    );
    expect(run(code)).toEqual([]);
  });

  it('follows calls to methods of the same class that notify Angular', () => {
    const code = component(
      `start() {
        setTimeout(() => { this.a = 1; this.refresh(); });
        setTimeout(() => { this.a = 2; this.outer(); });
        setTimeout(() => { this.a = 3; this.noop(); });
      }
      outer() { this.refresh(); }
      refresh() { this.cdr.markForCheck(); }
      noop() { this.noop(); }`,
      'a = 0; cdr = inject(ChangeDetectorRef);',
    );
    expect(run(code)).toEqual(['ZL003:9']);
  });

  it('ignores sync code and code before the first await', () => {
    const code = component(
      `async start() { this.a = 1; this.b = 2; await Promise.resolve(); }`,
      'a = 0; b = 0;',
    );
    expect(run(code)).toEqual([]);
  });

  it('ignores setters and accessor fields', () => {
    const code = component(
      `set v(x: number) { this._v.set(x); } start() { setTimeout(() => { this.v = 1; }); }`,
      '_v = signal(0);',
    );
    expect(run(code)).toEqual([]);
  });

  it('skips spec files by default', () => {
    const code = component(`start() { setTimeout(() => { this.a = 1; }); }`, 'a = 0;');
    expect(run(code, true)).toEqual([]);
  });

  it('skips plain classes', () => {
    const code = `export class Store { a = 0; start() { setTimeout(() => { this.a = 1; }); } }`;
    expect(run(code)).toEqual([]);
  });

  it('works for directives too', () => {
    const code = `import { Directive } from '@angular/core';
@Directive({ selector: '[x]' })
export class D { a = 0; start() { setTimeout(() => { this.a = 1; }); } }`;
    expect(run(code)).toEqual(['ZL003:3']);
  });
});

describe('NgZone and Zone rules', () => {
  it('needs NgZone to be imported before flagging zone APIs', () => {
    const code = `class A { start(zone: any) { zone.onStable.subscribe(); zone.run(() => 1); } }`;
    expect(run(code)).toEqual([]);
  });

  it('flags inject(NgZone).onMicrotaskEmpty and isStable', () => {
    const code = `import { NgZone, inject } from '@angular/core';
const a = inject(NgZone).onMicrotaskEmpty;
function f(ngZone: NgZone) { return ngZone.isStable; }`;
    expect(run(code)).toEqual(['ZL001:2', 'ZL001:3']);
  });

  it('flags NgZone.onError as a ZL001 error', () => {
    const code = `import { NgZone, inject } from '@angular/core';
function f(ngZone: NgZone) { ngZone.onError.subscribe(() => {}); }
const errors = inject(NgZone).onError;`;
    const findings = scanSource('/x/a.ts', 'a.ts', code, { isSpec: false }).findings;
    expect(findings.map(f => [f.ruleId, f.severity, f.line, f.message])).toEqual([
      ['ZL001', 'error', 2, 'NgZone.onError never emits without zone.js.'],
      ['ZL001', 'error', 3, 'NgZone.onError never emits without zone.js.'],
    ]);
  });

  it('does not flag unrelated onError properties', () => {
    expect(run(`class A { start(zone: any) { zone.onError.subscribe(); } }`)).toEqual([]);
    const code = `import { NgZone } from '@angular/core';
function f(logger: any) { return logger.onError; }`;
    expect(run(code)).toEqual([]);
  });

  it('does not flag ApplicationRef.isStable', () => {
    const code = `import { NgZone, ApplicationRef } from '@angular/core';
function f(appRef: ApplicationRef) { return appRef.isStable; }`;
    expect(run(code)).toEqual([]);
  });

  it('flags NgZone.assertInAngularZone()', () => {
    const code = `import { NgZone } from '@angular/core';
NgZone.assertInAngularZone();`;
    expect(run(code)).toEqual(['ZL001:2']);
  });

  it('flags window.Zone and globalThis.Zone', () => {
    const code = `const a = (window as any).Zone; const b = globalThis.Zone;`;
    expect(run(code)).toEqual(['ZL002:1', 'ZL002:1']);
  });

  it('does not flag Zone use guarded by typeof Zone', () => {
    const code = `function run(fn: () => void) { return typeof Zone !== 'undefined' ? Zone.root.run(fn) : fn(); }
function b() { if (typeof Zone === 'undefined') return; Zone.current.name; }
function c() { Zone.current.name; }`;
    expect(run(code)).toEqual(['ZL002:3']);
  });

  it('does not flag a local variable named Zone', () => {
    const code = `import { Zone } from './my-zone'; Zone.current;`;
    expect(run(code)).toEqual([]);
  });

  it('flags the old async() test helper', () => {
    expect(run(`import { async, TestBed } from '@angular/core/testing';\nbeforeEach(async(() => {}));`)).toEqual(['ZL004:1']);
  });

  it('flags zone.js imports', () => {
    expect(run(`import 'zone.js';`)).toEqual(['ZL008:1']);
  });

  it('respects ignore comments', () => {
    const code = `import { NgZone, inject } from '@angular/core';
// zoneless-doctor-ignore
const a = inject(NgZone).onStable;
const b = inject(NgZone).onStable; // zoneless-doctor-ignore`;
    expect(run(code)).toEqual([]);
    expect(run(`// zoneless-doctor-ignore-file\nimport 'zone.js';`)).toEqual([]);
  });
});
