import {DeviceEventEmitter} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';

/**
 * Central registry for SuperCollector button ids and the bridge from
 * Supernote button events into the React Native app.
 */

export const BUTTON_ID_COLLECT_LASSO = 7200;
export const BUTTON_ID_MANAGE_COLLECTORS = 7210;

export const PLUGIN_BUTTON_EVENT = 'collectorPluginButton';

let pendingButtonId: number | null = null;
let isRoutingInitialized = false;

export function initPluginRouting(): void {
  if (isRoutingInitialized) {
    return;
  }

  isRoutingInitialized = true;

  PluginManager.registerButtonListener({
    onButtonPress(event) {
      console.log(
        '[SuperCollectorRouting] button pressed',
        JSON.stringify(event),
      );

      pendingButtonId = event.id;


      DeviceEventEmitter.emit(PLUGIN_BUTTON_EVENT, {id: event.id});
    },
  });
}

export function checkPendingButton(): number | null {
  const buttonId = pendingButtonId;
  pendingButtonId = null;
  return buttonId;
}