import type { Severity } from '../types.js';

export interface RuleMeta {
  id: string;
  name: string;
  severity: Severity;
  title: string;
  fix: string;
}

export const RULES: Record<string, RuleMeta> = {
  ZL001: {
    id: 'ZL001',
    name: 'ngzone-stability-api',
    severity: 'error',
    title: 'NgZone stability API',
    fix: 'Use afterNextRender() for DOM work (Angular 16.2+). To wait until the app settles, use ApplicationRef.whenStable() (Angular 19+). Use ErrorHandler for centralized error handling instead of NgZone.onError.',
  },
  ZL002: {
    id: 'ZL002',
    name: 'zone-global',
    severity: 'error',
    title: 'Zone global used',
    fix: 'The Zone global does not exist without zone.js. Remove this code, or guard it with typeof Zone !== "undefined".',
  },
  ZL003: {
    id: 'ZL003',
    name: 'unnotified-async-change',
    severity: 'warning',
    title: 'State changed in async code without notifying Angular',
    fix: 'Make the field a signal() (Angular 16+), or inject ChangeDetectorRef and call markForCheck() after the change (any version).',
  },
  ZL004: {
    id: 'ZL004',
    name: 'zone-testing-api',
    severity: 'warning',
    title: 'Test helper that needs zone.js',
    fix: 'Use your test runner fake timers (vi.useFakeTimers() / jest.useFakeTimers()) and await fixture.whenStable().',
  },
  ZL005: {
    id: 'ZL005',
    name: 'ngzone-run',
    severity: 'info',
    title: 'NgZone.run / runOutsideAngular',
    fix: 'These do nothing without zone.js. Safe to keep, but you can remove them.',
  },
  ZL006: {
    id: 'ZL006',
    name: 'ngdocheck',
    severity: 'info',
    title: 'ngDoCheck hook',
    fix: 'ngDoCheck runs much less often without zone.js. Move the logic to computed() or effect().',
  },
  ZL007: {
    id: 'ZL007',
    name: 'zone-provider',
    severity: 'info',
    title: 'provideZoneChangeDetection()',
    fix: 'This keeps the app on zone.js. Remove it (Angular 21+) or replace it with provideZonelessChangeDetection() when the other findings are fixed.',
  },
  ZL008: {
    id: 'ZL008',
    name: 'zone-loaded',
    severity: 'info',
    title: 'zone.js is loaded',
    fix: 'Remove zone.js from polyfills and imports once the other findings are fixed, then uninstall it.',
  },
  ZL101: {
    id: 'ZL101',
    name: 'dependency-requires-zone',
    severity: 'warning',
    title: 'Dependency requires zone.js',
    fix: 'Check for a newer version of the library that supports zoneless apps, or ask the maintainers.',
  },
  ZL102: {
    id: 'ZL102',
    name: 'dependency-uses-zone-api',
    severity: 'warning',
    title: 'Dependency uses zone-only APIs',
    fix: 'Test this library with zoneless change detection, and check for a newer version that supports it.',
  },
};
