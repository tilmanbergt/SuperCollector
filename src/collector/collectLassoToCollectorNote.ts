import {
  PluginCommAPI,
  PluginFileAPI,
  PluginManager,
  PluginNoteAPI,
} from 'sn-plugin-lib';
import type {Element} from 'sn-plugin-lib';
import {COLLECTOR_LINK_LAYOUT} from './collectorConfig';
import {
  createBacklinkElementForCollectorPage,
  insertForwardLinkOnCurrentSourcePage,
} from './noteLinks';
import {recycleElements} from './recycle';
import {createElementsForCollector} from './cloneLassoElements';
import type {CapturedLasso} from './capturedLasso';
import {
  assertPlacementFitsCollectorRect,
  createCollectorPlacement,
  findNextCollectorInsertionTop,
} from './placement';
import {logDebug, logError} from './debugLog';
import type {
  CollectorConfig,
  CollectorTarget,
} from './model/collectorTypes';
import {
  DEFAULT_COLLECTOR,
  DEFAULT_COLLECTOR_TARGET,
} from './model/defaultCollectors';

export type CollectMode = 'elements' | 'stickerDiagnostic';

export type CollectLassoOptions = {
  mode?: CollectMode;
  verboseLogging?: boolean;
};

export type CollectLassoCommand = {
  captured: CapturedLasso;
  collector: CollectorConfig;
  target: CollectorTarget;
  options?: CollectLassoOptions;
};

export type CollectLassoResult = {
  targetPath: string;
  targetPage: number;
  copiedCount: number;
  skippedCount: number;
  message: string;
  mode: CollectMode;
  diagnosticStickerPath?: string;
};

function summarizeApiResponse<T>(
  response: {success: boolean; result?: T; error?: {message: string}},
): {
  success: boolean;
  hasResult: boolean;
  resultPreview: unknown;
  error: string | null;
} {
  return {
    success: response.success,
    hasResult: response.result !== undefined && response.result !== null,
    resultPreview:
      typeof response.result === 'string' ||
      typeof response.result === 'number' ||
      typeof response.result === 'boolean'
        ? response.result
        : response.result === undefined || response.result === null
          ? null
          : '[object]',
    error: response.error?.message ?? null,
  };
}

async function saveCurrentNoteBeforeFileWrites(label: string): Promise<void> {
  logDebug('saveCurrentNoteBeforeFileWrites start', {label});

  const response = await PluginNoteAPI.saveCurrentNote();

  logDebug('saveCurrentNoteBeforeFileWrites response', {
    label,
    success: response.success,
    hasResult: response.result !== undefined && response.result !== null,
    resultPreview:
      typeof response.result === 'boolean' ? response.result : '[object]',
    error: response.error?.message ?? null,
  });

  if (!response.success) {
    throw new Error(
      response.error?.message ??
        'Could not save current note before collector file write.',
    );
  }
}



async function saveStickerDiagnostic(
  captured: CapturedLasso,
): Promise<CollectLassoResult> {
  logDebug('saveStickerDiagnostic start', {
    sourcePath: captured.sourcePath,
    sourcePage: captured.sourcePage,
    itemCount: captured.items.length,
    itemKinds: captured.items.map(item => item.kind),
  });

  const pluginDir = await PluginManager.getPluginDirPath();
  const stickerPath = `${pluginDir}/supercollector-diagnostic-${Date.now()}.sticker`;

  const response = await PluginCommAPI.saveStickerByLasso(stickerPath);

  logDebug('saveStickerByLasso response', summarizeApiResponse(response));

  if (!response.success) {
    throw new Error(
      response.error?.message ?? 'Could not save diagnostic sticker.',
    );
  }

  return {
    targetPath: stickerPath,
    targetPage: -1,
    copiedCount: 0,
    skippedCount: captured.skippedCount,
    mode: 'stickerDiagnostic',
    diagnosticStickerPath: stickerPath,
    message:
      'Sticker diagnostic saved the current lasso as a sticker file. It did not insert into Collector.note.',
  };
}
function rectHeight(rect: {top: number; bottom: number}): number {
  return rect.bottom - rect.top;
}

function assertSupportedInsertStyle(target: CollectorTarget): void {
  if (target.insertStyle === 'firstFreeSpace') {
    throw new Error(
      'This collector target uses first-free-space insertion, but that insertion style is not implemented yet.',
    );
  }
}
function assertSupportedScaleMode(collector: CollectorConfig): void {
  const scaleMode = collector.behavior.scaleMode;

  if (scaleMode.kind === 'maxHeight' && scaleMode.maxHeight <= 0) {
    throw new Error('Collector maxHeight must be greater than 0.');
  }
}

export async function collectCapturedLassoToCollectorTarget({
  captured,
  collector,
  target,
  options = {},
}: CollectLassoCommand): Promise<CollectLassoResult> {
   let clonedElements: Element[] = [];
   let extraCreatedElements: Element[] = [];
  const mode = options.mode ?? 'elements';

  logDebug('collectCapturedLassoToCollectorTarget start', {
    collectorId: collector.id,
    collectorName: collector.name,
    collectorPath: collector.targetNotePath,
    targetId: target.id,
    targetName: target.name,
    targetPage: target.page,
    targetRect: target.rect,
    behavior: collector.behavior,
    sourcePath: captured.sourcePath,
    sourcePage: captured.sourcePage,
    lassoRect: captured.lassoRect,
    itemCount: captured.items.length,
    itemKinds: captured.items.map(item => item.kind),
    skippedDuringCapture: captured.skippedCount,
    mode,
    verboseLogging: options.verboseLogging ?? false,
  });

  try {
    if (captured.items.length === 0) {
      throw new Error('The captured lasso selection contains no supported elements.');
    }

    if (captured.sourcePath === collector.targetNotePath) {
      throw new Error(
        'Source note and collector target note are the same file. Refusing to collect.',
      );
    }

    if (mode === 'stickerDiagnostic') {
      return await saveStickerDiagnostic(captured);
    }

    assertSupportedScaleMode(collector);
assertSupportedInsertStyle(target);
    // await saveCurrentNoteBeforeFileWrites('before collector target insertElements');

    const targetPage = target.page;
    const insertRect = target.rect;

    const nextTop = await findNextCollectorInsertionTop({
      collectorPath: collector.targetNotePath,
      targetPage,
      insertRect,
      verticalGap: collector.behavior.verticalGap,
    });

   const contentTop = nextTop;

 const placement = await createCollectorPlacement({
   sourcePath: captured.sourcePath,
   sourcePage: captured.sourcePage,
   targetPath: collector.targetNotePath,
   targetPage,
   items: captured.items,
   fallbackLassoRect: captured.lassoRect,
   targetLeft: insertRect.left,
   targetTop: contentTop,
   scaleMode: collector.behavior.scaleMode,
 });

assertPlacementFitsCollectorRect(placement.placedContentBounds, {
  targetLeft: placement.placedContentBounds.left,
  targetTop: placement.placedContentBounds.top,
  insertRect,
});

const movedContentBottom = placement.placedContentBounds.bottom;

   const backlinkRect = collector.behavior.addBacklink
     ? {
         left: insertRect.left,
         top: movedContentBottom + COLLECTOR_LINK_LAYOUT.gapBelowLink,
         right: Math.min(
           insertRect.left + COLLECTOR_LINK_LAYOUT.width,
           insertRect.right,
         ),
         bottom:
           movedContentBottom +
           COLLECTOR_LINK_LAYOUT.gapBelowLink +
           COLLECTOR_LINK_LAYOUT.height,
       }
     : null;

   if (backlinkRect && backlinkRect.bottom > insertRect.bottom) {
     throw new Error(
       'Copied content fits, but the backlink does not fit below it in the collector target area.',
     );
   }

logDebug('createElementsForCollector start', {
  itemCount: captured.items.length,
  itemKinds: captured.items.map(item => item.kind),
  targetPage,
  pixelDelta: placement.pixelDelta,
  contentBounds: placement.contentBounds,
  backlinkRect,
  contentTop,
  visualScale: placement.visualScale,
  placedContentBounds: placement.placedContentBounds,
});

    const cloneResult = await createElementsForCollector({
      items: captured.items,
      placement,
      targetPage,
    });

    clonedElements = cloneResult.clonedElements;
  const elementsToInsert: Element[] = [...clonedElements];

    if (backlinkRect) {
      const backlinkElement = await createBacklinkElementForCollectorPage({
        collectorPage: targetPage,
        backlinkRect,
        sourcePath: captured.sourcePath,
        sourcePage: captured.sourcePage,
      });

      extraCreatedElements.push(backlinkElement);
      elementsToInsert.push(backlinkElement);
    }
    logDebug('createElementsForCollector complete', {
      copiedCount: cloneResult.copiedCount,
      skippedCount: cloneResult.skippedCount,
      clonedElementCount: clonedElements.length,
      clonedElementTypes: clonedElements.map(element => element.type),
    });

    if (clonedElements.length === 0) {
      throw new Error(
        'No supported elements were copied. Try handwriting, a normal textbox, or simple geometry.',
      );
    }

    logDebug('insertElements start', {
      collectorPath: collector.targetNotePath,
      targetPage,
      clonedElementCount: clonedElements.length,
      extraElementCount: extraCreatedElements.length,
      elementCount: elementsToInsert.length,
      elementTypes: elementsToInsert.map(element => element.type),
    });

    const insertElementsRes = await PluginFileAPI.insertElements(
      collector.targetNotePath,
      targetPage,
      elementsToInsert,
    );

    logDebug('insertElements response', summarizeApiResponse(insertElementsRes));

    if (!insertElementsRes.success) {
      throw new Error(
        insertElementsRes.error?.message ?? 'Could not insert copied elements.',
      );
    }



    if (collector.behavior.addSourceLink) {
      await insertForwardLinkOnCurrentSourcePage({
        sourcePath: captured.sourcePath,
        sourcePage: captured.sourcePage,
        sourceLassoRect: captured.lassoRect,
        collectorPath: collector.targetNotePath,
        collectorPage: targetPage,
      });
    }

    if (collector.behavior.sourceAction !== 'keep') {
      logDebug('collector source action not implemented yet', {
        sourceAction: collector.behavior.sourceAction,
      });
    }

    const displayPage = targetPage + 1;
    const totalSkipped = captured.skippedCount + cloneResult.skippedCount;

    const message =
      `Copied ${cloneResult.copiedCount} element(s) to ${collector.name} / ${target.name} on page ${displayPage}.` +
      (totalSkipped > 0
        ? ` Skipped ${totalSkipped} unsupported element(s).`
        : '');

    logDebug(`USER_STATUS: ${message}`, {
      collectorId: collector.id,
      collectorName: collector.name,
      targetId: target.id,
      targetName: target.name,
      targetPath: collector.targetNotePath,
      targetPage,
      displayPage,
      copiedCount: cloneResult.copiedCount,
      skippedDuringCapture: captured.skippedCount,
      skippedDuringClone: cloneResult.skippedCount,
      totalSkipped,
      mode,
    });

    return {
      targetPath: collector.targetNotePath,
      targetPage,
      copiedCount: cloneResult.copiedCount,
      skippedCount: totalSkipped,
      message,
      mode,
    };
  } catch (error) {
    logError('collectCapturedLassoToCollectorTarget failed', error, {
      collectorId: collector.id,
      collectorName: collector.name,
      collectorPath: collector.targetNotePath,
      targetId: target.id,
      targetName: target.name,
      targetPage: target.page,
      targetRect: target.rect,
      sourcePath: captured.sourcePath,
      sourcePage: captured.sourcePage,
      itemCount: captured.items.length,
      itemKinds: captured.items.map(item => item.kind),
      skippedDuringCapture: captured.skippedCount,
      mode,
    });

    throw error;
  } finally {
   await recycleElements(
      [...clonedElements, ...extraCreatedElements],
      'created collector insert elements',
    );
    logDebug('collectCapturedLassoToCollectorTarget finished', {
      clonedElementCount: clonedElements.length,
    });
  }
}

/**
 * Compatibility wrapper.
 *
 * Existing callers can still use the old function. New UI code should call
 * collectCapturedLassoToCollectorTarget().
 */
export async function collectCapturedLassoToCollectorNote(
  captured: CapturedLasso,
  options: CollectLassoOptions = {},
): Promise<CollectLassoResult> {
  return collectCapturedLassoToCollectorTarget({
    captured,
    collector: DEFAULT_COLLECTOR,
    target: DEFAULT_COLLECTOR_TARGET,
    options,
  });
}