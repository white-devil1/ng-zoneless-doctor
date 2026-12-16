export type Severity = 'error' | 'warning' | 'info';

export interface Finding {
  /** Rule id, for example "ZL003". */
  ruleId: string;
  severity: Severity;
  /** What is wrong, in one sentence. */
  message: string;
  /** Path relative to the scanned root, with forward slashes. */
  file: string;
  /** 1-based line. 0 when the finding is not tied to a line. */
  line: number;
  /** 1-based column. 0 when the finding is not tied to a column. */
  column: number;
  /** The source line, trimmed. */
  snippet?: string;
  /** Name of the npm package, for dependency findings. */
  packageName?: string;
}

export type ChangeDetectionMode =
  | 'zoneless'
  | 'zoneless-default'
  | 'zone'
  | 'unknown';

export interface PolyfillEntry {
  file: string;
  line: number;
  project: string;
  target: string;
  value: string;
  isTestTarget: boolean;
}

export interface ProjectStatus {
  root: string;
  name: string | null;
  angularVersion: string | null;
  angularMajor: number | null;
  /** zone.js is loaded for the app (polyfills, import or provideZoneChangeDetection). */
  appLoadsZone: boolean;
  /** zone.js is loaded for tests. */
  testsLoadZone: boolean;
  /** provideZonelessChangeDetection() (or the experimental one) is called. */
  hasZonelessProvider: boolean;
  /** provideZoneChangeDetection() is called. */
  hasZoneProvider: boolean;
  mode: ChangeDetectionMode;
  polyfills: PolyfillEntry[];
}

export interface DependencyReport {
  scanned: string[];
  notInstalled: string[];
}

export interface ScanSummary {
  files: number;
  errors: number;
  warnings: number;
  infos: number;
  score: number;
  grade: 'ready' | 'almost' | 'needs-work' | 'not-ready';
}

export interface ScanResult {
  tool: { name: string; version: string };
  project: ProjectStatus;
  findings: Finding[];
  dependencies: DependencyReport;
  summary: ScanSummary;
}

export interface ScanOptions {
  /** Glob patterns (relative to root) to skip. */
  ignore?: string[];
  /** Scan dependencies in node_modules. Default true. */
  dependencies?: boolean;
  /** Include spec files in the async-mutation check. Default false. */
  includeSpecsInMutationCheck?: boolean;
}
