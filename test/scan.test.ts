import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { computeScore, scan } from '../src/index.js';
import type { Finding, ScanResult } from '../src/types.js';

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

describe('zone-app fixture', () => {
  const result = scan(fixture('zone-app'));
  const byRule = (id: string) => result.findings.filter((f) => f.ruleId === id);

  it('reads the project status', () => {
    expect(result.project.name).toBe('zone-app');
    expect(result.project.angularVersion).toBe('19.2.5');
    expect(result.project.angularMajor).toBe(19);
    expect(result.project.mode).toBe('zone');
    expect(result.project.appLoadsZone).toBe(true);
    expect(result.project.testsLoadZone).toBe(true);
    expect(result.project.hasZoneProvider).toBe(true);
  });

  it('finds every hidden async change and nothing else', () => {
    const fields = byRule('ZL003').map((f) => f.message.match(/this\.(\w+)/)?.[1]).sort();
    expect(fields).toEqual(['data', 'items', 'loading', 'messages', 'scrolled', 'total']);
  });

  it('names why each change is async', () => {
    const reasons = Object.fromEntries(
      byRule('ZL003').map((f) => [f.message.match(/this\.(\w+)/)?.[1], f.message]),
    );
    expect(reasons.loading).toContain('setTimeout()');
    expect(reasons.items).toContain('.subscribe()');
    expect(reasons.total).toContain('.subscribe()');
    expect(reasons.scrolled).toContain('.addEventListener()');
    expect(reasons.messages).toContain('onmessage');
    expect(reasons.data).toContain('after an await');
  });

  it('does not check services', () => {
    expect(result.findings.some((f) => f.file.endsWith('data.service.ts'))).toBe(false);
  });

  it('flags NgZone stability APIs and the Zone global', () => {
    expect(byRule('ZL001').map((f) => f.message)).toEqual([
      'NgZone.onStable never emits without zone.js.',
      'NgZone.isInAngularZone() always returns false without zone.js.',
    ]);
    expect(byRule('ZL002')).toHaveLength(1);
  });

  it('flags zone-only test helpers with usage counts', () => {
    const msgs = byRule('ZL004').map((f) => f.message);
    expect(msgs).toContain('fakeAsync() needs zone.js (used 1 time in this file).');
    expect(msgs).toContain('tick() needs zone.js (used 2 times in this file).');
    expect(msgs).toContain('waitForAsync() needs zone.js (used 1 time in this file).');
  });

  it('reports info findings', () => {
    expect(byRule('ZL005')).toHaveLength(1);
    expect(byRule('ZL006')).toHaveLength(1);
    expect(byRule('ZL007')).toHaveLength(1);
    expect(byRule('ZL008').map((f) => `${f.file}:${f.line}`)).toEqual([
      'angular.json:8',
      'angular.json:12',
      'angular.json:12',
    ]);
  });

  it('checks dependencies', () => {
    expect(byRule('ZL101').map((f) => f.packageName)).toEqual(['old-zone-lib']);
    const zl102 = byRule('ZL102');
    expect(zl102.map((f) => f.packageName)).toEqual(['chart-lib']);
    expect(zl102[0].message).toContain('NgZone.onStable (1)');
    expect(result.dependencies.scanned.sort()).toEqual(['chart-lib', 'clean-lib']);
    expect(result.dependencies.notInstalled).toEqual(['not-installed-lib']);
  });

  it('sorts errors first and computes a score', () => {
    expect(result.findings[0].severity).toBe('error');
    expect(result.summary).toMatchObject({ errors: 3, warnings: 11, infos: 6, score: 45, grade: 'needs-work' });
  });

  it('can skip dependencies and ignore files', () => {
    const r = scan(fixture('zone-app'), { dependencies: false, ignore: ['**/*.spec.ts'] });
    expect(r.findings.some((f) => f.packageName)).toBe(false);
    expect(r.findings.some((f) => f.ruleId === 'ZL004')).toBe(false);
  });
});

describe('zoneless-app fixture', () => {
  const result = scan(fixture('zoneless-app'));

  it('is ready', () => {
    expect(result.findings).toEqual([]);
    expect(result.project.mode).toBe('zoneless');
    expect(result.summary.score).toBe(100);
    expect(result.summary.grade).toBe('ready');
  });
});

describe('computeScore', () => {
  const f = (ruleId: string, severity: Finding['severity'], packageName?: string): Finding => ({
    ruleId,
    severity,
    message: '',
    file: 'x.ts',
    line: 1,
    column: 1,
    packageName,
  });

  it('caps the penalty per rule', () => {
    const many = Array.from({ length: 50 }, () => f('ZL003', 'warning'));
    expect(computeScore(many)).toBe(55);
  });

  it('ignores info findings', () => {
    expect(computeScore([f('ZL008', 'info'), f('ZL005', 'info')])).toBe(100);
  });

  it('never goes below 0', () => {
    const all = [
      ...Array.from({ length: 5 }, () => f('ZL001', 'error')),
      ...Array.from({ length: 5 }, () => f('ZL002', 'error')),
      ...Array.from({ length: 20 }, () => f('ZL003', 'warning')),
      ...Array.from({ length: 20 }, () => f('ZL004', 'warning')),
    ];
    expect(computeScore(all)).toBe(0);
  });
});

describe('stripComments', async () => {
  const { stripComments } = await import('../src/deps.js');
  it('blanks comments and keeps code, strings and line breaks', () => {
    const src = "a(); // Zone.current\n/* Zone.root\n */ const u = 'http://x//y'; b(/* c */);";
    const out = stripComments(src);
    expect(out).not.toContain('Zone');
    expect(out).toContain("'http://x//y'");
    expect(out.split('\n')).toHaveLength(3);
    expect(out.length).toBe(src.length);
  });
});

describe('zonelessSupport', async () => {
  const { zonelessSupport } = await import('../src/report.js');
  it('matches the Angular timeline', () => {
    expect(zonelessSupport(4)).toContain('none');
    expect(zonelessSupport(18)).toContain('experimental');
    expect(zonelessSupport(20)).toContain('stable from 20.2');
    expect(zonelessSupport(22)).toBe('default in Angular 22');
    expect(zonelessSupport(null)).toContain('unknown');
  });
});

describe('report summary', async () => {
  const { formatMarkdown, formatText } = await import('../src/report.js');
  const resultWith = (errors: number, warnings: number): ScanResult => ({
    tool: { name: 'ng-zoneless-doctor', version: '0.0.0' },
    project: {
      root: '/tmp/app',
      name: 'app',
      angularVersion: '21.0.0',
      angularMajor: 21,
      appLoadsZone: false,
      testsLoadZone: false,
      hasZonelessProvider: true,
      hasZoneProvider: false,
      mode: 'zoneless',
      polyfills: [],
    },
    findings: [],
    dependencies: { scanned: [], notInstalled: [] },
    summary: { files: 1, errors, warnings, infos: 0, score: 90, grade: 'almost' },
  });

  it('uses singular text for one error and one warning', () => {
    expect(formatText(resultWith(1, 1))).toContain('1 error, 1 warning, 0 info');
    expect(formatMarkdown(resultWith(1, 1))).toContain('1 error, 1 warning, 0 info');
  });

  it('keeps plural text for other counts', () => {
    expect(formatText(resultWith(2, 0))).toContain('2 errors, 0 warnings, 0 info');
    expect(formatMarkdown(resultWith(2, 0))).toContain('2 errors, 0 warnings, 0 info');
  });
});
