import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import ts from 'typescript';
import type { DependencyReport, Finding } from './types.js';
import { findInstalledPackageJson, readJson } from './project.js';
import { toPosix } from './files.js';
import { RULES } from './rules/meta.js';

/** Packages that are known to handle both modes, or are not UI libraries. */
const SKIP = /^(@angular\/|@angular-devkit\/|@schematics\/|zone\.js$|rxjs$|tslib$|typescript$|@types\/)/;

const ZONE_API_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: 'NgZone.onStable', re: /\.onStable\b/g },
  { label: 'NgZone.onMicrotaskEmpty', re: /\.onMicrotaskEmpty\b/g },
  { label: 'NgZone.onUnstable', re: /\.onUnstable\b/g },
  { label: 'NgZone.assertInAngularZone', re: /\bassertInAngularZone\b/g },
  { label: 'Zone global', re: /\bZone\.(current|root|__symbol__|__load_patch)\b/g },
];

const BUNDLE_DIRS = ['fesm2022', 'fesm2020', 'fesm2015', 'fesm5', 'bundles'];
const MAX_BYTES_PER_PACKAGE = 8 * 1024 * 1024;

export function scanDependencies(root: string, dependencies: string[]): { findings: Finding[]; report: DependencyReport } {
  const findings: Finding[] = [];
  const report: DependencyReport = { scanned: [], notInstalled: [] };

  for (const name of dependencies) {
    if (SKIP.test(name)) continue;
    const pkgJsonPath = findInstalledPackageJson(root, name);
    if (!pkgJsonPath) {
      report.notInstalled.push(name);
      continue;
    }
    const pkg = readJson(pkgJsonPath) ?? {};
    const pkgDir = dirname(pkgJsonPath);
    const relPkgJson = toPosix(relative(root, pkgJsonPath));

    // ZL101: zone.js as a hard dependency or a required peer.
    const peerMeta = pkg.peerDependenciesMeta ?? {};
    const needsZone =
      !!pkg.dependencies?.['zone.js'] ||
      (!!pkg.peerDependencies?.['zone.js'] && !peerMeta['zone.js']?.optional);
    if (needsZone) {
      findings.push({
        ruleId: 'ZL101',
        severity: RULES.ZL101.severity,
        message: `${name}@${pkg.version} lists zone.js as a required dependency.`,
        file: relPkgJson,
        line: 0,
        column: 0,
        packageName: name,
      });
    }

    // Only Angular libraries can use NgZone.
    const isAngularLib =
      !!pkg.peerDependencies?.['@angular/core'] || !!pkg.dependencies?.['@angular/core'];
    if (!isAngularLib) continue;
    report.scanned.push(name);

    const hits = new Map<string, number>();
    let first: { file: string; line: number } | null = null;
    for (const file of bundleFiles(pkgDir, pkg)) {
      let text: string;
      try {
        text = readFileSync(file, 'utf8');
      } catch {
        continue;
      }
      text = stripComments(text);
      for (const { label, re } of ZONE_API_PATTERNS) {
        re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = re.exec(text))) {
          // typeof Zone !== 'undefined' ? Zone.root.run(fn) : fn() is safe.
          if (label === 'Zone global' && text.slice(Math.max(0, m.index - 200), m.index).includes('typeof Zone')) continue;
          hits.set(label, (hits.get(label) ?? 0) + 1);
          if (!first) first = { file, line: text.slice(0, m.index).split('\n').length };
        }
      }
    }
    if (hits.size > 0 && first) {
      const list = [...hits].map(([l, n]) => `${l} (${n})`).join(', ');
      findings.push({
        ruleId: 'ZL102',
        severity: RULES.ZL102.severity,
        message: `${name}@${pkg.version} uses zone-only APIs: ${list}.`,
        file: toPosix(relative(root, first.file)),
        line: first.line,
        column: 0,
        packageName: name,
      });
    }
  }
  return { findings, report };
}

/** The built JS files of an Angular library (Angular Package Format). */
function bundleFiles(pkgDir: string, pkg: any): string[] {
  const files: string[] = [];
  let bytes = 0;
  const addFile = (f: string): void => {
    if (files.includes(f) || !existsSync(f)) return;
    const size = statSync(f).size;
    if (bytes + size > MAX_BYTES_PER_PACKAGE) return;
    bytes += size;
    files.push(f);
  };
  const walkDir = (dir: string, depth: number): void => {
    if (depth > 4) return;
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const e of entries.sort()) {
      const full = join(dir, e);
      if (statSync(full).isDirectory()) walkDir(full, depth + 1);
      // Skip test helper entry points (for example lib-testing.mjs): they never run in the app.
      else if (/\.(mjs|js)$/.test(e) && !/testing/i.test(e)) addFile(full);
    }
  };

  // Only the newest bundle folder: older ones hold the same code.
  const dir = BUNDLE_DIRS.map((d) => join(pkgDir, d)).find((d) => existsSync(d));
  if (dir) walkDir(dir, 0);
  if (files.length === 0) {
    for (const entry of [pkg.module, pkg.es2022, pkg.fesm2022, pkg.main]) {
      if (typeof entry === 'string') addFile(join(pkgDir, entry));
    }
  }
  return files;
}

/** Replace comments with spaces (keeping line breaks) so text in comments does not match. */
export function stripComments(text: string): string {
  if (!text.includes('//') && !text.includes('/*')) return text;
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, text);
  const parts: string[] = [];
  let last = 0;
  let token = scanner.scan();
  while (token !== ts.SyntaxKind.EndOfFileToken) {
    if (token === ts.SyntaxKind.SingleLineCommentTrivia || token === ts.SyntaxKind.MultiLineCommentTrivia) {
      const start = scanner.getTokenStart();
      const end = scanner.getTokenEnd();
      parts.push(text.slice(last, start), text.slice(start, end).replace(/[^\n]/g, ' '));
      last = end;
    }
    token = scanner.scan();
  }
  parts.push(text.slice(last));
  return parts.join('');
}
