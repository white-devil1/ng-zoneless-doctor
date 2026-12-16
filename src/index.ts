import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import type { ChangeDetectionMode, Finding, ProjectStatus, ScanOptions, ScanResult, ScanSummary } from './types.js';
import { isSpecFile, toPosix, walk } from './files.js';
import { polyfillFindings, readPackageInfo, readPolyfills } from './project.js';
import { scanSource } from './rules/source.js';
import { scanDependencies } from './deps.js';
import { TOOL_NAME, TOOL_VERSION } from './version.js';

export type * from './types.js';
export { RULES } from './rules/meta.js';
export { formatText, formatMarkdown } from './report.js';

/** Scan an Angular workspace and report what blocks removing zone.js. */
export function scan(rootDir: string, options: ScanOptions = {}): ScanResult {
  const root = resolve(rootDir);
  const { tsFiles, projectJsonFiles } = walk(root, options.ignore);
  const pkg = readPackageInfo(root);
  const findings: Finding[] = [];

  let importsZone = false;
  let importsZoneTesting = false;
  let hasZonelessProvider = false;
  let hasZoneProvider = false;

  for (const file of tsFiles) {
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const rel = toPosix(relative(root, file));
    const res = scanSource(file, rel, text, {
      isSpec: isSpecFile(file),
      includeSpecsInMutationCheck: options.includeSpecsInMutationCheck,
    });
    findings.push(...res.findings);
    importsZone ||= res.facts.importsZone;
    importsZoneTesting ||= res.facts.importsZoneTesting;
    hasZonelessProvider ||= res.facts.hasZonelessProvider;
    hasZoneProvider ||= res.facts.hasZoneProvider;
  }

  const polyfills = readPolyfills(root, projectJsonFiles);
  findings.push(...polyfillFindings(polyfills));

  let dependencies = { scanned: [] as string[], notInstalled: [] as string[] };
  if (options.dependencies !== false) {
    const dep = scanDependencies(root, pkg.dependencies);
    findings.push(...dep.findings);
    dependencies = dep.report;
  }

  const appLoadsZone = importsZone || hasZoneProvider || polyfills.some((p) => !p.isTestTarget);
  const testsLoadZone = importsZoneTesting || polyfills.some((p) => p.isTestTarget);

  let mode: ChangeDetectionMode = 'unknown';
  if (hasZonelessProvider && !hasZoneProvider) mode = 'zoneless';
  else if (appLoadsZone) mode = 'zone';
  else if (pkg.angularMajor !== null && pkg.angularMajor >= 21) mode = 'zoneless-default';
  else if (pkg.angularMajor !== null) mode = 'zone';

  const project: ProjectStatus = {
    root,
    name: pkg.name,
    angularVersion: pkg.angularVersion,
    angularMajor: pkg.angularMajor,
    appLoadsZone,
    testsLoadZone,
    hasZonelessProvider,
    hasZoneProvider,
    mode,
    polyfills,
  };

  findings.sort(
    (a, b) =>
      severityRank(a.severity) - severityRank(b.severity) ||
      a.ruleId.localeCompare(b.ruleId) ||
      a.file.localeCompare(b.file) ||
      a.line - b.line,
  );

  return {
    tool: { name: TOOL_NAME, version: TOOL_VERSION },
    project,
    findings,
    dependencies,
    summary: summarize(findings, tsFiles.length),
  };
}

/** Points lost per finding, and the most one rule can lose. */
const WEIGHTS: Record<string, { each: number; cap: number }> = {
  ZL001: { each: 10, cap: 50 },
  ZL002: { each: 10, cap: 50 },
  ZL003: { each: 2, cap: 45 },
  ZL004: { each: 1, cap: 15 },
};
const DEFAULT_WEIGHT = { each: 3, cap: 30 };
const DEPENDENCY_WEIGHT = { each: 5, cap: 25 };

/**
 * Readiness score, 0-100. Each rule loses points per finding up to a cap,
 * so one noisy rule cannot hide the rest. Info findings cost nothing.
 */
export function computeScore(findings: Finding[]): number {
  const byRule = new Map<string, number>();
  let depPenalty = 0;
  for (const f of findings) {
    if (f.severity === 'info') continue;
    if (f.packageName) {
      depPenalty += DEPENDENCY_WEIGHT.each;
      continue;
    }
    const w = WEIGHTS[f.ruleId] ?? DEFAULT_WEIGHT;
    byRule.set(f.ruleId, Math.min(w.cap, (byRule.get(f.ruleId) ?? 0) + w.each));
  }
  const penalty = [...byRule.values()].reduce((a, b) => a + b, 0) + Math.min(DEPENDENCY_WEIGHT.cap, depPenalty);
  return Math.max(0, 100 - penalty);
}

function summarize(findings: Finding[], files: number): ScanSummary {
  const score = computeScore(findings);
  return {
    files,
    errors: findings.filter((f) => f.severity === 'error').length,
    warnings: findings.filter((f) => f.severity === 'warning').length,
    infos: findings.filter((f) => f.severity === 'info').length,
    score,
    grade: score >= 90 ? 'ready' : score >= 75 ? 'almost' : score >= 45 ? 'needs-work' : 'not-ready',
  };
}

function severityRank(s: Finding['severity']): number {
  return s === 'error' ? 0 : s === 'warning' ? 1 : 2;
}
