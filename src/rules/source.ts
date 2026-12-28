import ts from 'typescript';
import type { Finding } from '../types.js';
import { RULES } from './meta.js';

/** Facts about one source file that the project status needs. */
export interface SourceFacts {
  importsZone: boolean;
  importsZoneTesting: boolean;
  hasZonelessProvider: boolean;
  hasZoneProvider: boolean;
}

export interface SourceScanResult {
  findings: Finding[];
  facts: SourceFacts;
}

const ZONE_TESTING_HELPERS = new Set([
  'fakeAsync',
  'tick',
  'flush',
  'flushMicrotasks',
  'waitForAsync',
  'discardPeriodicTasks',
  // Old name of waitForAsync (Angular 2 to 10).
  'async',
]);

const NGZONE_STABILITY = new Set([
  'onStable',
  'onMicrotaskEmpty',
  'onUnstable',
  'onError',
  'isStable',
  'hasPendingMacrotasks',
  'hasPendingMicrotasks',
]);

const NGZONE_RUN = new Set(['run', 'runOutsideAngular', 'runGuarded', 'runTask']);

/** Functions whose result is a signal (or signal-like) value. */
const SIGNAL_FACTORIES = new Set([
  'signal',
  'computed',
  'linkedSignal',
  'input',
  'model',
  'output',
  'outputFromObservable',
  'toSignal',
  'viewChild',
  'viewChildren',
  'contentChild',
  'contentChildren',
  'resource',
  'rxResource',
  'httpResource',
  'form',
]);

/** Calls whose callback runs later, outside Angular's knowledge without zone.js. */
const ASYNC_FUNCTIONS = new Set([
  'setTimeout',
  'setInterval',
  'requestAnimationFrame',
  'requestIdleCallback',
  'queueMicrotask',
]);

const ASYNC_METHODS = new Set([
  'then',
  'catch',
  'finally',
  'subscribe',
  'addEventListener',
  'on',
  'once',
]);

const ARRAY_MUTATORS = new Set([
  'push',
  'pop',
  'shift',
  'unshift',
  'splice',
  'sort',
  'reverse',
  'fill',
  'copyWithin',
]);
const MAP_SET_MUTATORS = new Set(['set', 'delete', 'add', 'clear']);

/** Calls that tell Angular to refresh the view. */
const NOTIFY_METHODS = new Set(['markForCheck', 'detectChanges', 'tick']);

const IGNORE_LINE = 'zoneless-doctor-ignore';
const IGNORE_FILE = 'zoneless-doctor-ignore-file';

type FieldKind = 'signal' | 'service' | 'array' | 'map-set' | 'accessor' | 'value';

export function scanSource(
  fileName: string,
  relPath: string,
  text: string,
  opts: { isSpec: boolean; includeSpecsInMutationCheck?: boolean },
): SourceScanResult {
  const facts: SourceFacts = {
    importsZone: false,
    importsZoneTesting: false,
    hasZonelessProvider: false,
    hasZoneProvider: false,
  };
  const findings: Finding[] = [];
  if (text.includes(IGNORE_FILE)) return { findings, facts };

  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const lines = text.split(/\r?\n/);

  const add = (ruleId: string, node: ts.Node, message: string): void => {
    const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    const lineText = lines[pos.line] ?? '';
    const prevText = pos.line > 0 ? lines[pos.line - 1] : '';
    if (lineText.includes(IGNORE_LINE) || prevText.includes(IGNORE_LINE)) return;
    findings.push({
      ruleId,
      severity: RULES[ruleId].severity,
      message,
      file: relPath,
      line: pos.line + 1,
      column: pos.character + 1,
      snippet: lineText.trim().slice(0, 160),
    });
  };

  // ---- Imports -------------------------------------------------------------
  let importsNgZone = false;
  const localNames = new Set<string>();
  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
      const mod = stmt.moduleSpecifier.text;
      if (mod === 'zone.js' || mod.startsWith('zone.js/')) {
        if (opts.isSpec || /test|jasmine|jest|mocha|proxy/.test(mod)) facts.importsZoneTesting = true;
        else facts.importsZone = true;
        add('ZL008', stmt, `zone.js is imported here ("${mod}").`);
      }
      const named = stmt.importClause?.namedBindings;
      if (named && ts.isNamedImports(named)) {
        for (const el of named.elements) {
          const imported = (el.propertyName ?? el.name).text;
          localNames.add(el.name.text);
          if (mod === '@angular/core' && imported === 'NgZone') importsNgZone = true;
          if (mod === '@angular/core/testing' && ZONE_TESTING_HELPERS.has(imported)) {
            const uses = countIdentifier(sf, el.name.text) - 1;
            add(
              'ZL004',
              el,
              `${imported}() needs zone.js${uses > 0 ? ` (used ${uses} time${uses === 1 ? '' : 's'} in this file)` : ''}.`,
            );
          }
        }
      }
    }
    // Ambient declarations (declare const Zone) do not hide the global.
    if (ts.isVariableStatement(stmt) && !hasModifier(stmt, ts.SyntaxKind.DeclareKeyword)) {
      for (const d of stmt.declarationList.declarations) {
        if (ts.isIdentifier(d.name)) localNames.add(d.name.text);
      }
    }
    if ((ts.isClassDeclaration(stmt) || ts.isFunctionDeclaration(stmt)) && stmt.name) {
      if (!hasModifier(stmt, ts.SyntaxKind.DeclareKeyword)) localNames.add(stmt.name.text);
    }
  }

  // ---- Whole-file walk -----------------------------------------------------
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const callee = calleeName(node);
      if (callee === 'provideZonelessChangeDetection' || callee === 'provideExperimentalZonelessChangeDetection') {
        facts.hasZonelessProvider = true;
      }
      if (callee === 'provideZoneChangeDetection') {
        facts.hasZoneProvider = true;
        add('ZL007', node, 'provideZoneChangeDetection() keeps this app on zone.js.');
      }
      if (
        importsNgZone &&
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === 'NgZone'
      ) {
        const m = node.expression.name.text;
        if (m === 'assertInAngularZone') {
          add('ZL001', node, 'NgZone.assertInAngularZone() always throws without zone.js.');
        } else if (m === 'isInAngularZone') {
          add('ZL001', node, 'NgZone.isInAngularZone() always returns false without zone.js.');
        }
      }
    }

    if (ts.isPropertyAccessExpression(node)) {
      const name = node.name.text;
      const receiver = node.expression;
      if (importsNgZone && looksLikeZone(receiver, sf)) {
        if (NGZONE_STABILITY.has(name)) {
          add(
            'ZL001',
            node,
            name.startsWith('on')
              ? `NgZone.${name} never emits without zone.js.`
              : `NgZone.${name} never changes without zone.js, so code that checks it will not work as expected.`,
          );
        } else if (NGZONE_RUN.has(name) && ts.isCallExpression(node.parent) && node.parent.expression === node) {
          add('ZL005', node, `NgZone.${name}() has no effect without zone.js.`);
        }
      }
      // Zone.current / Zone.root / window.Zone
      if (ts.isIdentifier(receiver) && receiver.text === 'Zone' && !localNames.has('Zone')) {
        if (!isZoneGuarded(node, sf)) {
          add('ZL002', node, `Zone.${name} uses the zone.js global, which is undefined without zone.js.`);
        }
      } else if (name === 'Zone' && isGlobalObject(receiver) && !isZoneGuarded(node, sf)) {
        add('ZL002', node, 'The Zone global is undefined without zone.js.');
      }
    }

    if (ts.isClassDeclaration(node) && isAngularClass(node)) {
      for (const m of node.members) {
        if (ts.isMethodDeclaration(m) && m.name && ts.isIdentifier(m.name) && m.name.text === 'ngDoCheck') {
          add('ZL006', m.name, `${node.name?.text ?? 'This class'} uses ngDoCheck, which runs much less often without zone.js.`);
        }
      }
      if (!opts.isSpec || opts.includeSpecsInMutationCheck) {
        checkAsyncMutations(node, sf, add);
      }
    }

    ts.forEachChild(node, visit);
  };
  visit(sf);

  return { findings, facts };
}

// ---- ZL003: plain field changed in async code ------------------------------

function checkAsyncMutations(
  cls: ts.ClassDeclaration,
  sf: ts.SourceFile,
  add: (ruleId: string, node: ts.Node, message: string) => void,
): void {
  const fields = classifyFields(cls);
  const signalFields = new Set([...fields].filter(([, k]) => k === 'signal').map(([n]) => n));
  const notifier = methodNotifier(cls, signalFields);
  const reported = new Set<string>();

  const visit = (node: ts.Node): void => {
    const hit = mutatedField(node, fields);
    if (hit) {
      const ctx = asyncContext(node, cls);
      if (ctx && !notifier(ctx.fn)) {
        const key = `${ctx.fn.pos}:${hit.field}`;
        if (!reported.has(key)) {
          reported.add(key);
          add(
            'ZL003',
            node,
            `this.${hit.field} is changed ${ctx.reason}. Without zone.js the view may not update.`,
          );
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  for (const m of cls.members) visit(m);
}

function classifyFields(cls: ts.ClassDeclaration): Map<string, FieldKind> {
  const fields = new Map<string, FieldKind>();
  for (const m of cls.members) {
    if (ts.isPropertyDeclaration(m) && m.name && (ts.isIdentifier(m.name) || ts.isPrivateIdentifier(m.name))) {
      fields.set(m.name.text, kindOf(m.initializer, m.type));
    } else if ((ts.isGetAccessor(m) || ts.isSetAccessor(m)) && ts.isIdentifier(m.name)) {
      fields.set(m.name.text, 'accessor');
    } else if (ts.isConstructorDeclaration(m)) {
      for (const p of m.parameters) {
        if (ts.isIdentifier(p.name) && p.modifiers?.some(isAccessModifier)) {
          fields.set(p.name.text, 'service');
        }
      }
    }
  }
  return fields;
}

function kindOf(init: ts.Expression | undefined, type: ts.TypeNode | undefined): FieldKind {
  const typeText = type?.getText() ?? '';
  if (/\b(Writable|Input|Model)?Signal\b|\bResourceRef\b|\bHttpResourceRef\b/.test(typeText)) return 'signal';
  if (init) {
    let e: ts.Expression = init;
    while (ts.isAsExpression(e) || ts.isNonNullExpression(e) || ts.isParenthesizedExpression(e)) e = e.expression;
    if (ts.isCallExpression(e)) {
      const root = rootCallee(e.expression);
      if (root && SIGNAL_FACTORIES.has(root)) return 'signal';
      if (root === 'inject') return 'service';
    }
    if (ts.isArrayLiteralExpression(e)) return 'array';
    if (ts.isNewExpression(e) && ts.isIdentifier(e.expression)) {
      const n = e.expression.text;
      if (n === 'Array') return 'array';
      if (n === 'Map' || n === 'Set' || n === 'WeakMap' || n === 'WeakSet') return 'map-set';
    }
  }
  if (/\[\]\s*$|\bArray</.test(typeText)) return 'array';
  if (/^(Readonly)?(Map|Set)</.test(typeText)) return 'map-set';
  return 'value';
}

/** If node writes to a plain field of the component (this.x = / this.x++ / this.x.push()), return it. */
function mutatedField(node: ts.Node, fields: Map<string, FieldKind>): { field: string } | null {
  let target: ts.Expression | undefined;
  let viaMethod: string | undefined;

  if (ts.isBinaryExpression(node) && isAssignmentOperator(node.operatorToken.kind)) {
    target = node.left;
  } else if (
    (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
    (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken)
  ) {
    target = node.operand;
  } else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
    viaMethod = node.expression.name.text;
    target = node.expression.expression;
  } else {
    return null;
  }

  // Walk down to this.<field>
  let e: ts.Expression = target;
  let depth = 0;
  while (true) {
    if (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e)) {
      e = e.expression;
      continue;
    }
    if (ts.isPropertyAccessExpression(e) && e.expression.kind === ts.SyntaxKind.ThisKeyword) break;
    if (ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e)) {
      e = e.expression;
      depth++;
      continue;
    }
    return null;
  }
  const field = e.name.text;
  const kind = fields.get(field);
  if (!kind || kind === 'signal' || kind === 'service' || kind === 'accessor') return null;

  if (viaMethod) {
    if (depth > 0) return null;
    if (kind === 'array' && ARRAY_MUTATORS.has(viaMethod)) return { field };
    if (kind === 'map-set' && MAP_SET_MUTATORS.has(viaMethod)) return { field };
    return null;
  }
  return { field };
}

interface AsyncContext {
  fn: ts.FunctionLikeDeclaration;
  reason: string;
}

/** Find the innermost function around node that runs later (callback or after await). */
function asyncContext(node: ts.Node, cls: ts.ClassDeclaration): AsyncContext | null {
  let cur: ts.Node | undefined = node.parent;
  while (cur && cur !== cls) {
    if (ts.isFunctionExpression(cur) || ts.isFunctionDeclaration(cur)) {
      // `this` is rebound inside a regular function: not the component any more.
      return null;
    }
    if (ts.isArrowFunction(cur) || ts.isMethodDeclaration(cur) || ts.isConstructorDeclaration(cur)) {
      const fn = cur as ts.FunctionLikeDeclaration;
      if (fn.body && isAfterAwait(node, fn)) {
        return { fn, reason: 'after an await' };
      }
      if (ts.isArrowFunction(cur)) {
        const reason = callbackReason(cur);
        if (reason) return { fn, reason };
      }
    }
    cur = cur.parent;
  }
  return null;
}

function callbackReason(fn: ts.ArrowFunction): string | null {
  const p = fn.parent;
  if (ts.isCallExpression(p) && p.arguments.includes(fn)) {
    const name = calleeName(p);
    if (name && ASYNC_FUNCTIONS.has(name)) return `inside a ${name}() callback`;
    if (ts.isPropertyAccessExpression(p.expression)) {
      const m = p.expression.name.text;
      if (ASYNC_METHODS.has(m)) return `inside a .${m}() callback`;
    }
  }
  // subscribe({ next: v => ... })
  if (ts.isPropertyAssignment(p) && ts.isObjectLiteralExpression(p.parent)) {
    const call = p.parent.parent;
    if (ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === 'subscribe') {
      return 'inside a .subscribe() callback';
    }
  }
  // ws.onmessage = e => ...
  if (
    ts.isBinaryExpression(p) &&
    p.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    p.right === fn &&
    ts.isPropertyAccessExpression(p.left) &&
    /^on[a-z]+$/.test(p.left.name.text)
  ) {
    return `inside an ${p.left.name.text} handler`;
  }
  return null;
}

function isAfterAwait(node: ts.Node, fn: ts.FunctionLikeDeclaration): boolean {
  if (!hasModifier(fn, ts.SyntaxKind.AsyncKeyword) || !fn.body) return false;
  const start = node.getStart();
  let found = false;
  const visit = (n: ts.Node): void => {
    if (found) return;
    if (n !== fn.body && ts.isFunctionLike(n)) return;
    if ((ts.isAwaitExpression(n) && n.end <= start) || (ts.isForOfStatement(n) && n.awaitModifier && n.pos < start && n.end > start)) {
      found = true;
      return;
    }
    ts.forEachChild(n, visit);
  };
  visit(fn.body);
  return found;
}

/**
 * Returns a check: does this function tell Angular to refresh, directly
 * (markForCheck, detectChanges, tick, this.signal.set/update) or through
 * a method of the same class that does (this.refresh())?
 */
function methodNotifier(cls: ts.ClassDeclaration, signalFields: Set<string>): (fn: ts.FunctionLikeDeclaration) => boolean {
  const methods = new Map<string, ts.FunctionLikeDeclaration>();
  for (const m of cls.members) {
    if (ts.isMethodDeclaration(m) && m.name && ts.isIdentifier(m.name)) methods.set(m.name.text, m);
    if (ts.isPropertyDeclaration(m) && m.name && ts.isIdentifier(m.name) && m.initializer && ts.isArrowFunction(m.initializer)) {
      methods.set(m.name.text, m.initializer);
    }
  }
  const memo = new Map<string, boolean>();

  const check = (fn: ts.FunctionLikeDeclaration, stack: Set<string>): boolean => {
    let found = false;
    const visit = (n: ts.Node): void => {
      if (found) return;
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
        const m = n.expression.name.text;
        const obj = n.expression.expression;
        if (NOTIFY_METHODS.has(m)) found = true;
        else if ((m === 'set' || m === 'update') && ts.isPropertyAccessExpression(obj) && obj.expression.kind === ts.SyntaxKind.ThisKeyword && signalFields.has(obj.name.text)) {
          found = true;
        } else if (obj.kind === ts.SyntaxKind.ThisKeyword && methods.has(m) && !stack.has(m)) {
          found = methodNotifies(m, stack);
        }
      }
      if (!found) ts.forEachChild(n, visit);
    };
    if (fn.body) visit(fn.body);
    return found;
  };

  const methodNotifies = (name: string, stack: Set<string>): boolean => {
    const cached = memo.get(name);
    if (cached !== undefined) return cached;
    const fn = methods.get(name)!;
    const result = check(fn, new Set([...stack, name]));
    memo.set(name, result);
    return result;
  };

  return (fn) => check(fn, new Set());
}

// ---- Helpers ---------------------------------------------------------------

function isAngularClass(cls: ts.ClassDeclaration): boolean {
  const decorators = ts.canHaveDecorators(cls) ? ts.getDecorators(cls) ?? [] : [];
  return decorators.some((d) => {
    const e = d.expression;
    const n = ts.isCallExpression(e) ? calleeName(e) : ts.isIdentifier(e) ? e.text : null;
    return n === 'Component' || n === 'Directive';
  });
}

function calleeName(call: ts.CallExpression): string | null {
  const e = call.expression;
  if (ts.isIdentifier(e)) return e.text;
  if (ts.isPropertyAccessExpression(e) && isGlobalObject(e.expression)) return e.name.text;
  return null;
}

/** signal / input.required / toSignal -> root function name. */
function rootCallee(e: ts.Expression): string | null {
  if (ts.isIdentifier(e)) return e.text;
  if (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression)) return e.expression.text;
  return null;
}

function isGlobalObject(e: ts.Expression): boolean {
  while (ts.isParenthesizedExpression(e) || ts.isAsExpression(e)) e = e.expression;
  return ts.isIdentifier(e) && (e.text === 'window' || e.text === 'globalThis' || e.text === 'self');
}

/** this.ngZone / this._zone / zone / inject(NgZone) */
function looksLikeZone(e: ts.Expression, sf: ts.SourceFile): boolean {
  if (ts.isCallExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 'inject') {
    return e.arguments[0]?.getText(sf) === 'NgZone';
  }
  const name = ts.isPropertyAccessExpression(e) ? e.name.text : ts.isIdentifier(e) ? e.text : null;
  return !!name && /zone/i.test(name) && name !== 'Zone';
}

/** True when code before node, in the same function (or file), checks typeof Zone. */
function isZoneGuarded(node: ts.Node, sf: ts.SourceFile): boolean {
  let scope: ts.Node = node.parent;
  while (scope.parent && !ts.isFunctionLike(scope)) scope = scope.parent;
  const before = sf.text.slice(scope.getStart(sf), node.getStart(sf));
  return /typeof\s+(window\.|globalThis\.)?Zone\b/.test(before);
}

function countIdentifier(sf: ts.SourceFile, name: string): number {
  let n = 0;
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && node.text === name) n++;
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return n;
}

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return !!mods?.some((m) => m.kind === kind);
}

function isAccessModifier(m: ts.ModifierLike): boolean {
  return (
    m.kind === ts.SyntaxKind.PrivateKeyword ||
    m.kind === ts.SyntaxKind.PublicKeyword ||
    m.kind === ts.SyntaxKind.ProtectedKeyword ||
    m.kind === ts.SyntaxKind.ReadonlyKeyword
  );
}

function isAssignmentOperator(kind: ts.SyntaxKind): boolean {
  return kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;
}
