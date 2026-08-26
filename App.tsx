/**
 * @format
 */
// sn-plugin-lib 0.1.65 migration: runtime permission check (see PluginConfig.json "uses-permissions")
import {ensurePermissions} from './src/permissions';

import React, {useCallback, useEffect, useRef, useState} from 'react';
import {NativeModules, DeviceEventEmitter} from 'react-native';
import RNFS from 'react-native-fs';
import {PluginCommAPI, PluginManager} from 'sn-plugin-lib';
import {captureCurrentLassoTargetBounds} from './src/collector/targetBounds';
import {
  BUTTON_ID_COLLECT_LASSO,
  BUTTON_ID_MANAGE_COLLECTORS,
  PLUGIN_BUTTON_EVENT,
  checkPendingButton,
} from './src/pluginRouting';
import {
  captureCurrentLasso,
  type CapturedLasso,
} from './src/collector/capturedLasso';
import {
  collectCapturedLassoToCollectorTarget,
} from './src/collector/collectLassoToCollectorNote';
import {
  logDebug,
  logError,
  logUserStatus,
  setCollectorLoggingConfig,
} from './src/collector/debugLog';
import type {
  CollectorConfig,
  CollectorTarget,
} from './src/collector/model/collectorTypes';
import {
  exportCollectorRegistry,
  importCollectorRegistry,
  loadCollectorRegistry,
  saveCollectorRegistry,
} from './src/collector/model/collectorRegistry';
import {DEFAULT_COLLECTOR_REGISTRY} from './src/collector/model/defaultCollectors';
import {CollectorChooserView} from './src/collector/ui/CollectorChooserView';
import {CollectorManageView} from './src/collector/ui/CollectorManageView';
import {CollectorEditView} from './src/collector/ui/CollectorEditView';

type Screen =
  | {kind: 'chooser'}
  | {kind: 'manage'}
  | {kind: 'editCollector'; collectorId: string};
type ManageEntryMode = 'direct' | 'fromCollectorFlow';

type BackgroundCollectPayload = {
  version: 1;
  createdAt: number;
  captured: CapturedLasso;
  collector: CollectorConfig;
  target: CollectorTarget;
  options: {
    mode: 'elements';
    verboseLogging: boolean;
  };
};

const CollectorBridge = NativeModules.CollectorBridge as
  | {
      startCollectService?: (payloadPath: string) => Promise<boolean>;
    }
  | undefined;

async function clearLassoStateAfterOperation(label: string): Promise<void> {
  try {
    const api = PluginCommAPI as unknown as {
      setLassoBoxState?: (state: number) => Promise<{
        success: boolean;
        error?: {message: string};
      }>;
    };

    if (typeof api.setLassoBoxState !== 'function') {
      logDebug('setLassoBoxState unavailable', {label});
      return;
    }

    logDebug('setLassoBoxState start', {label, state: 1});

    const response = await api.setLassoBoxState(1);

    logDebug('setLassoBoxState response', {
      label,
      success: response.success,
      error: response.error?.message ?? null,
    });
  } catch (error) {
    logError('setLassoBoxState failed', error, {label});
  }
}
function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function writeBackgroundCollectPayload(
  payload: BackgroundCollectPayload,
): Promise<string> {
  const pluginDir = await PluginManager.getPluginDirPath();
  const payloadPath = `${pluginDir}/supercollector-background-${Date.now()}.json`;

  await RNFS.writeFile(payloadPath, JSON.stringify(payload), 'utf8');

  return payloadPath;
}

function App(props: any): React.JSX.Element {
    const resolveCurrentLassoTargetBounds = useCallback(async () => {
      return captureCurrentLassoTargetBounds();
    }, []);
      const requireApiResult = useCallback(
        <T,>(
          label: string,
          response: {success: boolean; result?: T; error?: {message: string}},
        ): T => {
          logDebug(`${label} response`, {
            success: response.success,
            hasResult: response.result !== undefined && response.result !== null,
            error: response.error?.message ?? null,
          });

          if (
            !response.success ||
            response.result === undefined ||
            response.result === null
          ) {
            throw new Error(response.error?.message ?? `${label} failed.`);
          }

          return response.result;
        },
        [],
      );

  const [manageEntryMode, setManageEntryMode] =
    useState<ManageEntryMode>('fromCollectorFlow');
  const [screen, setScreen] = useState<Screen>({kind: 'chooser'});
  const [status, setStatus] = useState(
    'Opening Collector and preparing to read lasso selection...',
  );
  const [isDetailedLogging] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [isSavingCollector, setIsSavingCollector] = useState(false);
  const [isCaptureReady, setIsCaptureReady] = useState(false);
  const [capturedLasso, setCapturedLasso] = useState<CapturedLasso | null>(null);
  const [collectors, setCollectors] = useState<CollectorConfig[]>(
    DEFAULT_COLLECTOR_REGISTRY.collectors,
  );
  const [selectedCollectorForTargets, setSelectedCollectorForTargets] =
    useState<CollectorConfig | null>(null);

  const capturedLassoRef = useRef<CapturedLasso | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const captureRunIdRef = useRef(0);



  const resolveCurrentNotePath = useCallback(async (): Promise<string> => {
    return requireApiResult(
      'getCurrentFilePath for collector edit',
      await PluginCommAPI.getCurrentFilePath(),
    );
  }, [requireApiResult]);

  const resolveCurrentPage = useCallback(async (): Promise<number> => {
    return requireApiResult(
      'getCurrentPageNum for collector edit',
      await PluginCommAPI.getCurrentPageNum(),
    );
  }, [requireApiResult]);
  const setUserStatus = useCallback((message: string, data?: unknown) => {
    setStatus(logUserStatus(message, data));
  }, []);
  const exportConfig = useCallback(async () => {
    setIsBusy(true);
    setUserStatus('Exporting collector config...');

    try {
      const exportPath = await exportCollectorRegistry();

      setUserStatus(`Exported collector config to ${exportPath}.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      logError('exportConfig failed', error);
      setUserStatus(`Export failed: ${message}`);
    } finally {
      setIsBusy(false);
    }
  }, [setUserStatus]);

  const importConfig = useCallback(async () => {
    setIsBusy(true);
    setUserStatus('Importing collector config...');

    try {
      const registry = await importCollectorRegistry();

      setCollectors(registry.collectors);
      setSelectedCollectorForTargets(null);
      setScreen({kind: 'manage'});

      setUserStatus(
        `Imported ${registry.collectors.length} collector(s) from config export.`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      logError('importConfig failed', error);
      setUserStatus(`Import failed: ${message}`);
    } finally {
      setIsBusy(false);
    }
  }, [setUserStatus]);


  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const closePluginView = useCallback(() => {
    clearCloseTimer();
    logDebug('closePluginView requested');
    PluginManager.closePluginView();
  }, [clearCloseTimer]);

  const closePluginViewSoon = useCallback(() => {
    clearCloseTimer();

    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      logDebug('closePluginViewSoon timer fired');
      PluginManager.closePluginView();
    }, 400);
  }, [clearCloseTimer]);

  const loadCollectors = useCallback(async () => {
    try {
      const registry = await loadCollectorRegistry();
      setCollectors(registry.collectors);

      logDebug('App loaded collector registry', {
        collectorCount: registry.collectors.length,
        collectorNames: registry.collectors.map(collector => collector.name),
      });
    } catch (error) {
      logError('App failed to load collector registry', error);
      setCollectors(DEFAULT_COLLECTOR_REGISTRY.collectors);
      setUserStatus('Could not load collector configuration. Using defaults.');
    }
  }, [setUserStatus]);

  const startCapture = useCallback(
    async (reason: string) => {
      const captureRunId = captureRunIdRef.current + 1;
      captureRunIdRef.current = captureRunId;

      logDebug('startCapture begin', {reason, captureRunId});

      setIsBusy(true);
      setIsCaptureReady(false);
      setCapturedLasso(null);
      capturedLassoRef.current = null;
      setSelectedCollectorForTargets(null);
      setScreen({kind: 'chooser'});

      setUserStatus('Reading lasso selection...', {reason, captureRunId});

      try {
        const captured = await captureCurrentLasso();

        if (captureRunId !== captureRunIdRef.current) {
          logDebug('startCapture ignored stale capture result', {
            reason,
            captureRunId,
            currentCaptureRunId: captureRunIdRef.current,
            itemCount: captured.items.length,
          });
          return;
        }

        capturedLassoRef.current = captured;
        setCapturedLasso(captured);
        setIsCaptureReady(true);

        setUserStatus(
          `Ready to collect ${captured.items.length} item(s).`,
          {
            sourcePath: captured.sourcePath,
            sourcePage: captured.sourcePage,
            lassoRect: captured.lassoRect,
            itemKinds: captured.items.map(item => item.kind),
            skippedDuringCapture: captured.skippedCount,
            captureRunId,
          },
        );

        logDebug('startCapture success', {
          reason,
          captureRunId,
          sourcePath: captured.sourcePath,
          sourcePage: captured.sourcePage,
          itemCount: captured.items.length,
          itemKinds: captured.items.map(item => item.kind),
          skippedDuringCapture: captured.skippedCount,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        if (captureRunId !== captureRunIdRef.current) {
          logDebug('startCapture ignored stale capture error', {
            reason,
            captureRunId,
            currentCaptureRunId: captureRunIdRef.current,
            message,
          });
          return;
        }

        logError('startCapture failed', error, {reason, captureRunId});
        setIsCaptureReady(false);
        setCapturedLasso(null);
        capturedLassoRef.current = null;
        setUserStatus(`Collect failed: ${message}`, {reason, captureRunId});
      } finally {
        if (captureRunId === captureRunIdRef.current) {
          setIsBusy(false);
        }

        logDebug('startCapture finished', {reason, captureRunId});
      }
    },
    [setUserStatus],
  );

  const executeCollect = useCallback(
    async (collector: CollectorConfig, target: CollectorTarget) => {
      logDebug('executeCollect pressed', {
        collectorId: collector.id,
        collectorName: collector.name,
        targetId: target.id,
        targetName: target.name,
        hasCapturedLasso: !!capturedLassoRef.current,
        isCaptureReady,
        isBusy,
      });

      if (isBusy) {
        setUserStatus('Collector is still working. Please wait.');
        return;
      }

      const lassoToCollect = capturedLassoRef.current;

      if (!lassoToCollect || !isCaptureReady) {
        setUserStatus(
          'Collect failed: No captured lasso selection is available.',
        );
        return;
      }

      setIsBusy(true);
      setUserStatus(`Collecting to ${collector.name} / ${target.name}...`, {
        collectorId: collector.id,
        collectorName: collector.name,
        targetId: target.id,
        targetName: target.name,
        sourcePath: lassoToCollect.sourcePath,
        sourcePage: lassoToCollect.sourcePage,
        itemCount: lassoToCollect.items.length,
        itemKinds: lassoToCollect.items.map(item => item.kind),
        skippedDuringCapture: lassoToCollect.skippedCount,
      });

      try {
        const result = await collectCapturedLassoToCollectorTarget({
          captured: lassoToCollect,
          collector,
          target,
          options: {
            mode: 'elements',
            verboseLogging: isDetailedLogging,
          },
        });

        capturedLassoRef.current = null;
        setCapturedLasso(null);
        setIsCaptureReady(false);
        setSelectedCollectorForTargets(null);
        captureRunIdRef.current += 1;

        await clearLassoStateAfterOperation('successful collect');

        setUserStatus(result.message, {
          targetPath: result.targetPath,
          targetPage: result.targetPage,
          copiedCount: result.copiedCount,
          skippedCount: result.skippedCount,
        });

        logDebug('successful collect completed; closing plugin view shortly', {
          mode: result.mode,
        });

        closePluginViewSoon();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        logError('executeCollect failed', error, {
          collectorId: collector.id,
          targetId: target.id,
        });

        setUserStatus(`Collect failed: ${message}`);
      } finally {
        setIsBusy(false);
        logDebug('executeCollect finished');
      }
    },
    [
      isBusy,
      isCaptureReady,
      setUserStatus,
      isDetailedLogging,
      closePluginViewSoon,
    ],
  );

const executeCollectInBackground = useCallback(
  async (collector: CollectorConfig, target: CollectorTarget) => {
    const lassoToCollect = capturedLassoRef.current;

    logDebug('executeCollectInBackground pressed', {
      collectorId: collector.id,
      collectorName: collector.name,
      targetId: target.id,
      targetName: target.name,
      hasCapturedLasso: !!lassoToCollect,
      isCaptureReady,
      isBusy,
    });

    if (isBusy) {
      setUserStatus('Collector is still working. Please wait.');
      return;
    }

    if (!lassoToCollect || !isCaptureReady) {
      setUserStatus(
        'Background collect failed: No captured lasso selection is available.',
      );
      return;
    }

    if (!CollectorBridge?.startCollectService) {
      setUserStatus('Background collect failed: native bridge is unavailable.');
      logError('CollectorBridge.startCollectService not found');
      return;
    }

    setIsBusy(true);
    setUserStatus(`Starting background collection to ${target.name}...`);

    try {
      const payloadPath = await writeBackgroundCollectPayload({
        version: 1,
        createdAt: Date.now(),
        captured: lassoToCollect,
        collector,
        target,
        options: {
          mode: 'elements',
          verboseLogging: isDetailedLogging,
        },
      });

      logDebug('background collect payload written', {
        payloadPath,
        collectorId: collector.id,
        targetId: target.id,
        itemCount: lassoToCollect.items.length,
      });

      await CollectorBridge.startCollectService(payloadPath);

      capturedLassoRef.current = null;
      setCapturedLasso(null);
      setIsCaptureReady(false);
      setSelectedCollectorForTargets(null);
      captureRunIdRef.current += 1;

      setUserStatus(`Background collection started for ${target.name}.`);
      logDebug('background collect service started; closing plugin view');

      setTimeout(() => {
        closePluginView();
      }, 300);
    } catch (error) {
      logError('Failed to initiate background collection', error);
      setUserStatus('Failed to start background process.');
    } finally {
      setIsBusy(false);
    }
  },
  [
    closePluginView,
    isBusy,
    isCaptureReady,
    isDetailedLogging,
    setUserStatus,
  ],
);
  const saveEditedCollector = useCallback(
    async (updatedCollector: CollectorConfig) => {
      setIsSavingCollector(true);
      setUserStatus(`Saving collector ${updatedCollector.name}...`);

      try {
        const nextCollectors = collectors.map(collector =>
          collector.id === updatedCollector.id ? updatedCollector : collector,
        );

        const nextRegistry = {
          version: 1 as const,
          collectors: nextCollectors,
        };

        await saveCollectorRegistry(nextRegistry);
        setCollectors(nextCollectors);
        setScreen({kind: 'manage'});
        setUserStatus(`Saved collector ${updatedCollector.name}.`);

        logDebug('collector saved from edit screen', {
          collectorId: updatedCollector.id,
          collectorName: updatedCollector.name,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        logError('saveEditedCollector failed', error, {
          collectorId: updatedCollector.id,
        });

        setUserStatus(`Could not save collector: ${message}`);
      } finally {
        setIsSavingCollector(false);
      }
    },
    [collectors, setUserStatus],
  );



  useEffect(() => {
    setCollectorLoggingConfig({
      verbose: isDetailedLogging,
    });
  }, [isDetailedLogging]);

  useEffect(() => {
    void loadCollectors();
  }, [loadCollectors]);

  // sn-plugin-lib 0.1.65 migration: request FILE:READ/FILE:WRITE before wiring up
  // button routing (declared in PluginConfig.json's "uses-permissions"). Collect
  // reads/writes note elements, so if the permission is denied we show a status
  // message instead of letting the first action fail with a host error code
  // (1500/1501/1503).
  useEffect(() => {
    logDebug('App mounted');

    let subscription: {remove: () => void} | undefined;

    (async () => {
      const granted = await ensurePermissions();
      if (!granted) {
        logError('Required permission denied on mount');
        setUserStatus(
          'Missing permission: enable file read/write access for SuperCollector to work.',
        );
        return;
      }

     const routeButton = (buttonId: number) => {
       logDebug('routeButton', {buttonId});

       if (buttonId === BUTTON_ID_COLLECT_LASSO) {
         void startCapture('collect lasso button');
         return;
       }

  if (buttonId === BUTTON_ID_MANAGE_COLLECTORS) {
    setSelectedCollectorForTargets(null);
    setManageEntryMode('direct');
    setScreen({kind: 'manage'});
    setUserStatus('Manage collectors.');
    void loadCollectors();
    return;
  }

       setUserStatus(`Unknown button id ${buttonId}.`);
     };

    const pendingButton = checkPendingButton();

    if (pendingButton !== null) {
      logDebug('pending button found on mount', {pendingButton});
      routeButton(pendingButton);
    } else {
      logDebug('no pending button found on mount; opening Manage collectors');
      setManageEntryMode('direct');
      setScreen({kind: 'manage'});
      setUserStatus('Manage collectors.');
    }

    subscription = DeviceEventEmitter.addListener(
      PLUGIN_BUTTON_EVENT,
      ({id}: {id: number}) => {
        logDebug('live plugin button event', {id});
        checkPendingButton();
        routeButton(id);
      },
    );
    })();

    return () => {
      logDebug('App unmount cleanup start');
      subscription?.remove();
      clearCloseTimer();
      capturedLassoRef.current = null;
      captureRunIdRef.current += 1;
      logDebug('App unmount cleanup complete; no source native elements held');
    };
  }, [
    clearCloseTimer,
    setUserStatus,
    startCapture,
  ]);

  const itemCount = capturedLasso?.items.length ?? 0;
  const skippedDuringCapture = capturedLasso?.skippedCount ?? 0;

   if (screen.kind === 'manage') {
     const isDirectManage = manageEntryMode === 'direct';

     return (
       <CollectorManageView
         collectors={collectors}
         isBusy={isBusy}
         status={status}
         backLabel={isDirectManage ? 'Cancel' : 'Back'}
         onEditCollector={collectorId =>
           setScreen({kind: 'editCollector', collectorId})
         }
         onImportConfig={() => {
           void importConfig();
         }}
         onExportConfig={() => {
           void exportConfig();
         }}
         onBack={
           isDirectManage
             ? closePluginView
             : () => setScreen({kind: 'chooser'})
         }
       />
     );
   }

  if (screen.kind === 'editCollector') {
    const collector = collectors.find(item => item.id === screen.collectorId);

    return collector ? (
<CollectorEditView
  collector={collector}
  isSaving={isSavingCollector}
  onSave={updatedCollector => {
    void saveEditedCollector(updatedCollector);
  }}
  onCancel={() => setScreen({kind: 'manage'})}
  onResolveCurrentNotePath={resolveCurrentNotePath}
  onResolveCurrentPage={resolveCurrentPage}
  onCaptureCurrentLassoTargetBounds={resolveCurrentLassoTargetBounds}
/>
    ) : (
      <CollectorManageView
        collectors={collectors}
        onEditCollector={collectorId =>
          setScreen({kind: 'editCollector', collectorId})
        }
        onBack={() => setScreen({kind: 'chooser'})}
      />
    );
  }

  return (
    <CollectorChooserView
      collectors={collectors}
      status={status}
      isBusy={isBusy}
      isCaptureReady={isCaptureReady}
      itemCount={itemCount}
      skippedDuringCapture={skippedDuringCapture}
      selectedCollectorForTargets={selectedCollectorForTargets}
      onCollect={(collector, target) => {
        void executeCollect(collector, target);
      }}
      onCollectInBackground={(collector, target) => {
        void executeCollectInBackground(collector, target);
      }}
      onShowTargets={collector => setSelectedCollectorForTargets(collector)}
      onBackToCollectors={() => setSelectedCollectorForTargets(null)}
      onManageCollectors={() => {
        setManageEntryMode('fromCollectorFlow');
        setScreen({kind: 'manage'});
      }}
      onCancel={closePluginView}
    />
  );
}

export default App;
