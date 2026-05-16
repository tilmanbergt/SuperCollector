/**
 * @format
 */

/**
 * SuperCollector plugin entry point.
 *
 * Minimal version:
 * - initialize plugin runtime
 * - initialize central button routing
 * - register one lasso toolbar button
 */

import {AppRegistry, Image} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';
import App from './App';
import {name as appName} from './app.json';
import {
  BUTTON_ID_COLLECT_LASSO,
  initPluginRouting,
} from './src/pluginRouting';

console.log('[SuperCollector] index.js loaded', appName);

AppRegistry.registerComponent(appName, () => App);

PluginManager.init();
initPluginRouting();

console.log('[SuperCollector] PluginManager initialized');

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