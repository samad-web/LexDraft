// court-mode-connectivity: "Open settings" in the offline popup takes the
// advocate straight to the phone's mobile data / Wi-Fi settings (Android app).
import { Capacitor, registerPlugin } from '@capacitor/core';

interface NetworkSettingsPlugin { open(): Promise<void> }
const NetworkSettings = registerPlugin<NetworkSettingsPlugin>('NetworkSettings');

/** Only the Android app can open phone settings (a web page cannot), and only
 *  app versions that carry the native part (2.5+); older ones run the live site. */
export function canOpenNetworkSettings(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('NetworkSettings');
}

export async function openNetworkSettings(): Promise<boolean> {
  if (!canOpenNetworkSettings()) return false;
  try {
    await NetworkSettings.open();
    return true;
  } catch {
    return false;
  }
}
