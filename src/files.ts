import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  'out-tsc',
  '.angular',
  '.git',
  '.nx',
  'coverage',
  'tmp',
  '.cache',
]);

/** Turn a simple glob (*, **, ?) into a RegExp matched against a relative path. */
export function globToRegExp(glob: string): RegExp {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        re += '.*';
        i++;
        if (glob[i + 1] === '/') i++;
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else if ('.+^${}()|[]\\'.includes(c)) {
      re += '\\' + c;
    } else {
      re += c;
    }
  }
  // A pattern without a slash matches at any depth, and a folder matches everything inside.
  const prefix = glob.includes('/') ? '^' : '(^|/)';
  return new RegExp(prefix + re + '(/.*)?$');
}

export function toPosix(p: string): string {
  return p.split(sep).join('/');
}

export interface WalkResult {
  tsFiles: string[];
  projectJsonFiles: string[];
}

/** List TypeScript source files (and Nx project.json files) under root. */
export function walk(root: string, ignore: string[] = []): WalkResult {
  const ignores = ignore.map(globToRegExp);
  const tsFiles: string[] = [];
  const projectJsonFiles: string[] = [];

  const visit = (dir: string): void => {
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of entries) {
      const full = join(dir, name);
      const rel = toPosix(relative(root, full));
      if (ignores.some((r) => r.test(rel))) continue;
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        if (SKIP_DIRS.has(name) || name.startsWith('.')) continue;
        visit(full);
      } else if (name.endsWith('.ts') && !name.endsWith('.d.ts')) {
        tsFiles.push(full);
      } else if (name === 'project.json') {
        projectJsonFiles.push(full);
      }
    }
  };

  visit(root);
  tsFiles.sort();
  projectJsonFiles.sort();
  return { tsFiles, projectJsonFiles };
}

export function isSpecFile(path: string): boolean {
  const p = toPosix(path);
  return (
    /\.(spec|test|cy|e2e)\.ts$/.test(p) ||
    /(^|\/)(test|test-setup|setup-jest|jest-setup|setup-tests|setup-test|vitest-setup|karma)\.ts$/.test(p)
  );
}
