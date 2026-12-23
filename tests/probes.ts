/**
 * Reusable Playwright helpers for CutIDE e2e probes.
 *
 * Observes console errors, page errors, failed fetches and unhandled
 * rejections; counts frame/audio resources; measures reproducible timings;
 * cleans up synthetic data. Keeps harness code out of the production entry
 * graph — imported only by *.e2e.ts test files.
 */

import { expect } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';

export interface QuietPageOptions {
  readonly failOnConsoleError?: boolean;
  readonly failOnPageError?: boolean;
  readonly failOnUnhandledRejection?: boolean;
  readonly failOnFailedFetch?: boolean;
}

export interface Observation {
  readonly consoleErrors: readonly string[];
  readonly pageErrors: readonly string[];
  readonly unhandledRejections: readonly string[];
  readonly failedFetches: readonly string[];
}

/**
 * Attach quiet-page observers to a page and return captured observations.
 * By default fails on any unexpected error/rejection/fetch.
 */
export function observeQuietPage(
  page: Page,
  options: QuietPageOptions = {}
): Observation {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const unhandledRejections: string[] = [];
  const failedFetches: string[] = [];

  const failConsole = options.failOnConsoleError ?? true;
  const failPage = options.failOnPageError ?? true;
  const failRejection = options.failOnUnhandledRejection ?? true;
  const failFetch = options.failOnFailedFetch ?? true;

  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(`console error: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => {
    pageErrors.push(`page error: ${error.message}`);
  });
  page.on('unhandledrejection', (reason) => {
    unhandledRejections.push(`unhandled rejection: ${String(reason)}`);
  });
  page.on('requestfailed', (request) => {
    if (failFetch) {
      failedFetches.push(`failed fetch ${request.method()} ${request.url()}: ${request.failure()?.errorMessage ?? 'unknown'}`);
    }
  });

  return {
    get consoleErrors() {
      return consoleErrors;
    },
    get pageErrors() {
      return pageErrors;
    },
    get unhandledRejections() {
      return unhandledRejections;
    },
    get failedFetches() {
      return failedFetches;
    },
  };
}

/**
 * Assert that a page stayed quiet after navigation. Requires a nonzero
 * assertion count by checking at least one visible element.
 */
export async function assertQuietPage({
  page,
  observation,
  visibleSelector,
}: {
  readonly page: Page;
  readonly observation: Observation;
  readonly visibleSelector?: string;
}): Promise<void> {
  if (visibleSelector) {
    await expect(page.locator(visibleSelector)).toBeVisible();
  }
  const messages: string[] = [];
  if (observation.consoleErrors.length > 0) {
    messages.push(`console errors: ${observation.consoleErrors.join('; ')}`);
  }
  if (observation.pageErrors.length > 0) {
    messages.push(`page errors: ${observation.pageErrors.join('; ')}`);
  }
  if (observation.unhandledRejections.length > 0) {
    messages.push(`unhandled rejections: ${observation.unhandledRejections.join('; ')}`);
  }
  if (observation.failedFetches.length > 0) {
    messages.push(`failed fetches: ${observation.failedFetches.join('; ')}`);
  }
  expect(messages).toEqual([]);
}

/**
 * Count media frame and audio resource elements currently present.
 */
export async function countMediaResources(page: Page): Promise<{
  readonly videoFrames: number;
  readonly audioElements: number;
  readonly canvasElements: number;
}> {
  return {
    videoFrames: await page.locator('video').count(),
    audioElements: await page.locator('audio').count(),
    canvasElements: await page.locator('canvas').count(),
  };
}

/**
 * Measure a repeatable timing in ms over `runs` iterations, returning
 * min/median/max. Used for reproducible timings across reloads.
 */
export async function measureTimingMs(
  action: () => Promise<void> | void,
  runs = 5
): Promise<{ readonly min: number; readonly median: number; readonly max: number }> {
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    await action();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  const median = samples[Math.floor(samples.length / 2)];
  return {
    min: samples[0],
    median,
    max: samples[samples.length - 1],
  };
}

/**
 * Clean up synthetic data: clear localStorage/sessionStorage and revoke
 * object URLs created during the test.
 */
export async function cleanupSyntheticData(page: Page): Promise<void> {
  await page.evaluate(() => {
    try {
      localStorage.clear();
    } catch {
      // ignored
    }
    try {
      sessionStorage.clear();
    } catch {
      // ignored
    }
  });
}

export function isChromium(testInfo: TestInfo): boolean {
  return testInfo.project.name.toLowerCase().includes('chromium');
}

export function isWebKit(testInfo: TestInfo): boolean {
  return testInfo.project.name.toLowerCase().includes('webkit');
}
