import type {Element} from 'sn-plugin-lib';
import {logDebug, logError} from './debugLog';

export async function recycleElementIfPossible(
  element: Element,
  label: string,
): Promise<{recycled: boolean; skipped: boolean; failed: boolean}> {
  try {
    const maybeRecycle = (element as unknown as {recycle?: unknown}).recycle;

    if (typeof maybeRecycle !== 'function') {
      return {
        recycled: false,
        skipped: true,
        failed: false,
      };
    }

    await maybeRecycle.call(element);

    return {
      recycled: true,
      skipped: false,
      failed: false,
    };
  } catch (error) {
    logError(`Could not recycle element during ${label}`, error, {
      elementType: element.type,
      numInPage: element.numInPage,
      uuid: element.uuid,
    });

    return {
      recycled: false,
      skipped: false,
      failed: true,
    };
  }
}

export async function recycleElements(
  elements: Element[],
  label: string,
): Promise<void> {
  let recycledCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (const element of elements) {
    const result = await recycleElementIfPossible(element, label);

    if (result.recycled) {
      recycledCount += 1;
    }

    if (result.skipped) {
      skippedCount += 1;
    }

    if (result.failed) {
      failedCount += 1;
    }
  }

  logDebug(`recycleElements complete: ${label}`, {
    count: elements.length,
    recycledCount,
    skippedWithoutRecycleCount: skippedCount,
    failedCount,
  });
}