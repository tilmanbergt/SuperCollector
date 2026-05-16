/**
 * @format
 */

/**
 * Main SuperCollector UI shell.
 *
 * Snapshot MVP version:
 * - opens from the lasso toolbar
 * - immediately captures the lasso selection into plain JS snapshot data
 * - keeps the dialog open after capture
 * - lets the user confirm copying to Collector.note
 * - mirrors every user-facing status message into adb logs
 */

import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  DeviceEventEmitter,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';
import {
  BUTTON_ID_COLLECT_LASSO,
  PLUGIN_BUTTON_EVENT,
  checkPendingButton,
} from './src/pluginRouting';
import {
  captureCurrentLasso,
  type CapturedLasso,
} from './src/collector/capturedLasso';
import {
  collectCapturedLassoToCollectorNote,
  type CollectMode,
} from './src/collector/collectLassoToCollectorNote';import {
  logDebug,
  logError,
  logUserStatus,
  setCollectorLoggingConfig,
} from './src/collector/debugLog';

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


function App(): React.JSX.Element {
  const [status, setStatus] = useState(
    'Opening Collector and preparing to read lasso selection...',
  );
  const [isDetailedLogging, setIsDetailedLogging] = useState(false);
  const [collectMode, setCollectMode] = useState<CollectMode>('elements');
  const [isBusy, setIsBusy] = useState(false);
  const [isCaptureReady, setIsCaptureReady] = useState(false);
  const [capturedLasso, setCapturedLasso] = useState<CapturedLasso | null>(null);

  const capturedLassoRef = useRef<CapturedLasso | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const captureRunIdRef = useRef(0);

  const setUserStatus = useCallback((message: string, data?: unknown) => {
    setStatus(logUserStatus(message, data));
  }, []);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const closePluginView = useCallback(() => {
    clearCloseTimer();
    logDebug('closePluginView requested by user');
    PluginManager.closePluginView();
  }, [clearCloseTimer]);

  const startCapture = useCallback(
    async (reason: string) => {
      const captureRunId = captureRunIdRef.current + 1;
      captureRunIdRef.current = captureRunId;

      logDebug('startCapture begin', {reason, captureRunId});

      setIsBusy(true);
      setIsCaptureReady(false);
      setCapturedLasso(null);
      capturedLassoRef.current = null;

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

  const executeCollect = useCallback(async () => {
    logDebug('executeCollect pressed', {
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
    setUserStatus('Copying captured lasso selection to Collector.note...', {
      sourcePath: lassoToCollect.sourcePath,
      sourcePage: lassoToCollect.sourcePage,
      itemCount: lassoToCollect.items.length,
      itemKinds: lassoToCollect.items.map(item => item.kind),
      skippedDuringCapture: lassoToCollect.skippedCount,
    });

    try {
      const result = await collectCapturedLassoToCollectorNote(
        lassoToCollect,
        {
          mode: collectMode,
          verboseLogging: isDetailedLogging,
        },
      );
capturedLassoRef.current = null;
setCapturedLasso(null);
setIsCaptureReady(false);
captureRunIdRef.current += 1;


      setUserStatus(result.message, {
        targetPath: result.targetPath,
        targetPage: result.targetPage,
        copiedCount: result.copiedCount,
        skippedCount: result.skippedCount,
      });
  logDebug('successful collect completed; plugin left open for diagnosis', {
        mode: result.mode,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      logError('executeCollect failed', error);
      setUserStatus(`Collect failed: ${message}`);
    } finally {
      setIsBusy(false);
      logDebug('executeCollect finished');
    }
  }, [isBusy, isCaptureReady, setUserStatus,collectMode,
                                            isDetailedLogging]);
  useEffect(() => {
    setCollectorLoggingConfig({
      verbose: isDetailedLogging,
    });
  }, [isDetailedLogging]);
  useEffect(() => {
    logDebug('App mounted');

    const routeButton = (buttonId: number) => {
      logDebug('routeButton', {buttonId});

      if (buttonId === BUTTON_ID_COLLECT_LASSO) {
        void startCapture('collect lasso button');
        return;
      }

      setUserStatus(`Unknown button id ${buttonId}.`);
    };

    const pendingButton = checkPendingButton();

    if (pendingButton !== null) {
      logDebug('pending button found on mount', {pendingButton});
      routeButton(pendingButton);
    } else {
      logDebug(
        'no pending button found on mount; starting capture anyway because Collector currently opens only from lasso',
      );
      void startCapture('no pending button on mount');
    }

    const subscription = DeviceEventEmitter.addListener(
      PLUGIN_BUTTON_EVENT,
      ({id}: {id: number}) => {
        logDebug('live plugin button event', {id});
        checkPendingButton();
        routeButton(id);
      },
    );

    return () => {
      logDebug('App unmount cleanup start');
      subscription.remove();
      clearCloseTimer();
      capturedLassoRef.current = null;
      captureRunIdRef.current += 1;
      capturedLassoRef.current = null;
      logDebug('App unmount cleanup complete; no source native elements held');
    };
  }, [
    clearCloseTimer,
    setUserStatus,
    startCapture,
  ]);

  const itemCount = capturedLasso?.items.length ?? 0;
  const skippedDuringCapture = capturedLasso?.skippedCount ?? 0;
  const canCollect = isCaptureReady && !isBusy && !!capturedLasso && itemCount > 0;

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.card}>
        <Text style={styles.title}>Collect to Collector.note</Text>

        <Text style={styles.body}>
            This will copy the lasso content captured when this dialog opened. Close and
            reopen from the lasso toolbar to capture a new selection.
        </Text>

        <Text style={styles.status}>{status}</Text>

        <View style={styles.metaBox}>
          <Text style={styles.metaText}>
            Capture:{' '}
            {isCaptureReady
              ? `${itemCount} item(s) ready`
              : isBusy
                ? 'reading...'
                : 'not ready'}
          </Text>

          {skippedDuringCapture > 0 ? (
            <Text style={styles.metaText}>
              Skipped during capture: {skippedDuringCapture}
            </Text>
          ) : null}
        </View>
        <View style={styles.optionBox}>
          <Text style={styles.optionTitle}>Diagnostic options</Text>

          <TouchableOpacity
            style={styles.optionRow}
            disabled={isBusy}
            onPress={() => setIsDetailedLogging(value => !value)}>
            <Text style={styles.optionText}>
              Detailed logging: {isDetailedLogging ? 'on' : 'off'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.optionRow}
            disabled={isBusy}
            onPress={() =>
              setCollectMode(value =>
                value === 'elements' ? 'stickerDiagnostic' : 'elements',
              )
            }>
            <Text style={styles.optionText}>
              Mode:{' '}
              {collectMode === 'elements'
                ? 'manual element copy'
                : 'sticker diagnostic'}
            </Text>
          </TouchableOpacity>

          {collectMode === 'stickerDiagnostic' ? (
            <Text style={styles.optionHint}>
              Sticker mode saves the lasso as a diagnostic sticker file only.
              It does not insert into Collector.note.
            </Text>
          ) : null}
        </View>
        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={styles.button}
            disabled={isBusy}
            onPress={closePluginView}>
            <Text style={styles.buttonText}>Cancel</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.button,
              !canCollect ? styles.disabledButton : null,
            ]}
            disabled={!canCollect}
            onPress={executeCollect}>
            <Text style={styles.buttonText}>
              {isBusy ? 'Working...' : 'Collect now'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#ffffff',
    padding: 24,
    justifyContent: 'center',
  },
  card: {
    borderWidth: 1,
    borderColor: '#000000',
    padding: 24,
    backgroundColor: '#ffffff',
  },
  title: {
    fontSize: 26,
    color: '#000000',
    marginBottom: 16,
    fontWeight: '700',
  },
  body: {
    fontSize: 18,
    color: '#000000',
    marginBottom: 16,
    lineHeight: 26,
  },
  status: {
    fontSize: 15,
    color: '#000000',
    marginBottom: 16,
    lineHeight: 22,
  },
  metaBox: {
    borderWidth: 1,
    borderColor: '#000000',
    padding: 10,
    marginBottom: 24,
  },
  metaText: {
    fontSize: 14,
    color: '#000000',
    lineHeight: 20,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 16,
  },
  button: {
    borderWidth: 1,
    borderColor: '#000000',
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  disabledButton: {
    opacity: 0.4,
  },
  buttonText: {
    fontSize: 18,
    color: '#000000',
  },
optionBox: {
    borderWidth: 1,
    borderColor: '#000000',
    padding: 10,
    marginBottom: 24,
  },
  optionTitle: {
    fontSize: 15,
    color: '#000000',
    fontWeight: '700',
    marginBottom: 8,
  },
  optionRow: {
    borderWidth: 1,
    borderColor: '#000000',
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginTop: 8,
  },
  optionText: {
    fontSize: 15,
    color: '#000000',
  },
  optionHint: {
    fontSize: 13,
    color: '#000000',
    marginTop: 8,
    lineHeight: 18,
  },
});

export default App;