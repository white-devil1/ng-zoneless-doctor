#!/usr/bin/env node
import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scan } from './index.js';
import { formatMarkdown, formatText } from './report.js';
import { TOOL_NAME, TOOL_VERSION } from './version.js';
import type { ScanResult } from './types.js';

const HELP = `${TOOL_NAME} v${TOOL_VERSION}
Find what will break before you remove zone.js from an Angular app.

Usage
  npx ${TOOL_NAME} [path] [options]

Options
  --format <text|json|md>   Output format (default: text)
  --output <file>           Write the report to a file
  --fail-on <level>         Exit with code 1 on: error (default), warning, none
  --min-score <n>           Exit with code 1 if the score is below n
  --ignore <glob>           Skip files (repeatable), e.g. --ignore "src/legacy/**"
  --no-deps                 Do not scan libraries in node_modules
  --include-specs           Also run the async-change check (ZL003) on spec files
  --hide-info               Hide info findings in text output
  --all                     Show every finding (text output shows 10 per rule)
  --no-color                Plain text output
  -v, --version             Print the version
  -h, --help                Print this help

Ignore one line with a comment: // zoneless-doctor-ignore
Ignore a whole file:           // zoneless-doctor-ignore-file
`;

interface Args {
  path: string;
  format: 'text' | 'json' | 'md';
  output?: string;
  failOn: 'error' | 'warning' | 'none';
  minScore?: number;
  ignore: string[];
  deps: boolean;
  includeSpecs: boolean;
  hideInfo: boolean;
  all: boolean;
  color: boolean;
}

function parseArgs(argv: string[]): Args | 'help' | 'version' {
  const a: Args = {
    path: '.',
    format: 'text',
    failOn: 'error',
    ignore: [],
    deps: true,
    includeSpecs: false,
    hideInfo: false,
    all: false,
    color: !!process.stdout.isTTY && !process.env.NO_COLOR,
  };
  let pathSet = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const [flag, inline] = arg.startsWith('--') && arg.includes('=') ? [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)] : [arg, undefined];
    const value = (): string => {
      const v = inline ?? argv[++i];
      if (v === undefined) fail(`Missing value for ${flag}`);
      return v;
    };
    switch (flag) {
      case '-h':
      case '--help':
        return 'help';
      case '-v':
      case '--version':
        return 'version';
      case '--format': {
        const v = value();
        if (v !== 'text' && v !== 'json' && v !== 'md' && v !== 'markdown') fail(`Unknown format: ${v}`);
        a.format = v === 'markdown' ? 'md' : (v as Args['format']);
        break;
      }
      case '--json':
        a.format = 'json';
        break;
      case '--output':
      case '-o':
        a.output = value();
        break;
      case '--fail-on': {
        const v = value();
        if (v !== 'error' && v !== 'warning' && v !== 'none') fail(`Unknown --fail-on level: ${v}`);
        a.failOn = v as Args['failOn'];
        break;
      }
      case '--min-score': {
        const n = Number(value());
        if (!Number.isFinite(n)) fail('--min-score needs a number');
        a.minScore = n;
        break;
      }
      case '--ignore':
        a.ignore.push(value());
        break;
      case '--no-deps':
        a.deps = false;
        break;
      case '--include-specs':
        a.includeSpecs = true;
        break;
      case '--hide-info':
        a.hideInfo = true;
        break;
      case '--all':
        a.all = true;
        break;
      case '--no-color':
        a.color = false;
        break;
      case '--color':
        a.color = true;
        break;
      default:
        if (arg.startsWith('-')) fail(`Unknown option: ${arg}\nRun with --help to see the options.`);
        if (pathSet) fail(`Only one path is allowed, got "${a.path}" and "${arg}".`);
        a.path = arg;
        pathSet = true;
    }
  }
  return a;
}

function fail(msg: string): never {
  process.stderr.write(`${TOOL_NAME}: ${msg}\n`);
  process.exit(2);
}

function exitCode(result: ScanResult, args: Args): number {
  const { errors, warnings, score } = result.summary;
  if (args.failOn === 'error' && errors > 0) return 1;
  if (args.failOn === 'warning' && errors + warnings > 0) return 1;
  if (args.minScore !== undefined && score < args.minScore) return 1;
  return 0;
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  if (args === 'help') {
    process.stdout.write(HELP);
    return;
  }
  if (args === 'version') {
    process.stdout.write(`${TOOL_VERSION}\n`);
    return;
  }
  const root = resolve(args.path);
  if (!existsSync(root)) fail(`Path not found: ${args.path}`);
  if (!existsSync(resolve(root, 'package.json')) && !existsSync(resolve(root, 'angular.json'))) {
    process.stderr.write(
      `${TOOL_NAME}: no package.json or angular.json in ${root}. Run it from your Angular project folder.\n`,
    );
  }

  const result = scan(root, {
    ignore: args.ignore,
    dependencies: args.deps,
    includeSpecsInMutationCheck: args.includeSpecs,
  });

  let report: string;
  if (args.format === 'json') report = JSON.stringify(result, null, 2);
  else if (args.format === 'md') report = formatMarkdown(result);
  else
    report = formatText(result, {
      color: args.output ? false : args.color,
      limitPerRule: args.all ? 0 : 10,
      hideInfo: args.hideInfo,
    });

  if (args.output) {
    writeFileSync(args.output, report + '\n');
    process.stdout.write(`Report written to ${args.output} (score ${result.summary.score}/100)\n`);
  } else {
    process.stdout.write(report + '\n');
  }
  process.exitCode = exitCode(result, args);
}

main();
