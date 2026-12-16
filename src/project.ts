import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import type { Finding, PolyfillEntry } from './types.js';
import { toPosix } from './files.js';
import { RULES } from './rules/meta.js';

export function readJson(path: string): any | null {
  try {
    const text = readFileSync(path, 'utf8');
    const { config, error } = ts.parseConfigFileTextToJson(path, text);
    return error ? null : config;
  } catch {
    return null;
  }
}

export interface PackageInfo {
  name: string | null;
  angularVersion: string | null;
  angularMajor: number | null;
  dependencies: string[];
}

export function readPackageInfo(root: string): PackageInfo {
  const pkg = readJson(join(root, 'package.json')) ?? {};
  const deps: Record<string, string> = pkg.dependencies ?? {};
  let angularVersion: string | null = null;

  const installed = findInstalledPackageJson(root, '@angular/core');
  if (installed) angularVersion = readJson(installed)?.version ?? null;
  if (!angularVersion) {
    angularVersion = deps['@angular/core'] ?? pkg.devDependencies?.['@angular/core'] ?? null;
  }
  const m = angularVersion?.match(/(\d+)\./);
  return {
    name: pkg.name ?? null,
    angularVersion,
    angularMajor: m ? Number(m[1]) : null,
    dependencies: Object.keys(deps),
  };
}

/** Find node_modules/<name>/package.json from root, walking up (for hoisted monorepos). */
export function findInstalledPackageJson(root: string, name: string): string | null {
  let dir = root;
  for (let i = 0; i < 6; i++) {
    const p = join(dir, 'node_modules', name, 'package.json');
    if (existsSync(p)) return p;
    const parent = join(dir, '..');
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

const TEST_TARGET = /test|karma|jest|vitest|web-test-runner/i;

/** Read zone.js entries from polyfills in angular.json and Nx project.json files. */
export function readPolyfills(root: string, projectJsonFiles: string[]): PolyfillEntry[] {
  const entries: PolyfillEntry[] = [];

  const collect = (file: string, projectName: string, targets: Record<string, any> | undefined, text: string, cursor: { i: number }) => {
    if (!targets || typeof targets !== 'object') return;
    for (const [targetName, target] of Object.entries(targets)) {
      if (!target || typeof target !== 'object') continue;
      const builder = String(target.builder ?? target.executor ?? '');
      const isTest = TEST_TARGET.test(targetName) || TEST_TARGET.test(builder);
      const blocks = [target.options, ...Object.values(target.configurations ?? {})];
      for (const block of blocks) {
        if (!block || typeof block !== 'object') continue;
        const pf = block.polyfills;
        const list: string[] = Array.isArray(pf) ? pf : typeof pf === 'string' ? [pf] : [];
        for (const value of list) {
          if (typeof value !== 'string' || !/^zone\.js(\/|$)/.test(value)) continue;
          entries.push({
            file: toPosix(relative(root, file)),
            line: lineOf(text, `"${value}"`, cursor),
            project: projectName,
            target: targetName,
            value,
            isTestTarget: isTest || value.startsWith('zone.js/testing'),
          });
        }
      }
    }
  };

  const angularJson = join(root, 'angular.json');
  if (existsSync(angularJson)) {
    const text = readFileSync(angularJson, 'utf8');
    const ws = readJson(angularJson);
    const cursor = { i: 0 };
    for (const [name, project] of Object.entries<any>(ws?.projects ?? {})) {
      collect(angularJson, name, project?.architect ?? project?.targets, text, cursor);
    }
  }
  for (const file of projectJsonFiles) {
    const text = readFileSync(file, 'utf8');
    const pj = readJson(file);
    collect(file, pj?.name ?? toPosix(relative(root, file)), pj?.targets, text, { i: 0 });
  }
  return entries;
}

export function polyfillFindings(entries: PolyfillEntry[]): Finding[] {
  return entries.map((e) => ({
    ruleId: 'ZL008',
    severity: RULES.ZL008.severity,
    message: `"${e.value}" is in the polyfills of ${e.project}:${e.target}${e.isTestTarget ? ' (tests)' : ''}.`,
    file: e.file,
    line: e.line,
    column: 0,
  }));
}

function lineOf(text: string, needle: string, cursor: { i: number }): number {
  let idx = text.indexOf(needle, cursor.i);
  if (idx === -1) idx = text.indexOf(needle);
  if (idx === -1) return 0;
  cursor.i = idx + needle.length;
  return text.slice(0, idx).split('\n').length;
}
