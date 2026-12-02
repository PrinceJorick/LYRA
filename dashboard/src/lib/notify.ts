/** Browser notifications for new possible events: LYRA's own on/off switch on top of the browser permission. */
const KEY = 'lyra.notify';

export const notifySupported = () => typeof Notification !== 'undefined';
export const notifyBlocked = () => notifySupported() && Notification.permission === 'denied';
export function notifyEnabled() {
  if (!notifySupported() || Notification.permission !== 'granted') return false;
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}
/** On: asks the browser for permission when needed. Off: LYRA stops showing notifications (the permission stays). */
export async function setNotify(on: boolean): Promise<boolean> {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // private mode: the choice lasts for this page only
  }
  if (on && notifySupported() && Notification.permission === 'default') await Notification.requestPermission();
  return notifyEnabled();
}
