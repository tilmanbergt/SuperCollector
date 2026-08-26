import {AppRegistry, Image} from 'react-native';
import RNFS from 'react-native-fs';
import {PluginManager} from 'sn-plugin-lib';
import App from './App';
import {name as appName} from './app.json';
import {
  BUTTON_ID_COLLECT_LASSO,
  BUTTON_ID_MANAGE_COLLECTORS,
  initPluginRouting,
} from './src/pluginRouting';

console.log('[SuperCollector] index.js loaded', appName);

AppRegistry.registerComponent(appName, () => App);

PluginManager.init();
initPluginRouting();

console.log('[SuperCollector] PluginManager initialized');
PluginManager.registerButton(1, ['NOTE'], {
id: BUTTON_ID_MANAGE_COLLECTORS,
name: JSON.stringify({
en: 'Manage Collectors',
zh_CN: 'Manage Collectors',
zh_TW: 'Manage Collectors',
ja: 'Manage Collectors',
}),
icon: Image.resolveAssetSource(require('./assets/icon.png')).uri,
showType: 1,
});
PluginManager.registerButton(2, ['NOTE'], {
id: BUTTON_ID_COLLECT_LASSO,
name: JSON.stringify({
en: 'Collect',
zh_CN: 'Collect',
zh_TW: 'Collect',
ja: 'Collect',
}),
icon: Image.resolveAssetSource(require('./assets/icon.png')).uri,
showType: 1,
editDataTypes: [0, 1, 2, 3, 4, 5],
});

console.log('[SuperCollector] lasso Collect button registered');


AppRegistry.registerHeadlessTask('SuperCollectorTask', () => async taskData => {
  const payloadPath = taskData?.payloadPath;

  console.log(
    '[SuperCollectorTask] started',
    JSON.stringify({payloadPath, startedAt: taskData?.startedAt ?? null}),
  );

  try {
    if (!payloadPath) {
      throw new Error('SuperCollectorTask missing payloadPath.');
    }

    const rawPayload = await RNFS.readFile(payloadPath, 'utf8');
    const payload = JSON.parse(rawPayload);
    const {collectCapturedLassoToCollectorTarget} = require('./src/collector/collectLassoToCollectorNote');
    const {setCollectorLoggingConfig} = require('./src/collector/debugLog');

    setCollectorLoggingConfig({
      verbose: payload.options?.verboseLogging ?? false,
    });

    const result = await collectCapturedLassoToCollectorTarget({
      captured: payload.captured,
      collector: payload.collector,
      target: payload.target,
      options: payload.options ?? {mode: 'elements', verboseLogging: false},
    });

    console.log(
      '[SuperCollectorTask] finished',
      JSON.stringify({
        targetPath: result.targetPath,
        targetPage: result.targetPage,
        copiedCount: result.copiedCount,
        skippedCount: result.skippedCount,
        mode: result.mode,
      }),
    );
  } catch (err) {
    console.error('[SuperCollectorTask] failed', err);
  } finally {
    if (payloadPath) {
      try {
        await RNFS.unlink(payloadPath);
        console.log('[SuperCollectorTask] payload removed', payloadPath);
      } catch (cleanupError) {
        console.log(
          '[SuperCollectorTask] payload cleanup skipped',
          String(cleanupError),
        );
      }
    }
  }
});
