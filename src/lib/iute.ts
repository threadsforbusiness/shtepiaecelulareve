/**
 * IutePay frontend loader.
 * Loads iutepay.js and iutepay.css once from the IUTE base URL,
 * then calls iute.configure(publicKey, "sq").
 * The admin key NEVER reaches the browser — only the public key is used here.
 */

const IUTE_ENV = import.meta.env.VITE_IUTE_ENV || 'live';
const IUTE_PUBLIC_KEY = import.meta.env.VITE_IUTE_PUBLIC_KEY || '';

const IUTE_BASE = IUTE_ENV === 'staging'
  ? 'https://ecom-stage.iutecredit.al'
  : 'https://ecom.iutecredit.al';

let loadPromise: Promise<boolean> | null = null;

export function getIuteBase(): string {
  return IUTE_BASE;
}

export function hasIutePublicKey(): boolean {
  return Boolean(IUTE_PUBLIC_KEY);
}

export function getIuteEnv(): string {
  return IUTE_ENV;
}

/**
 * Loads the IUTE script and CSS, then configures with the public key.
 * Returns true if window.iute is available and configured, false otherwise.
 * Cached so repeated calls don't re-load the script.
 */
export function loadIute(): Promise<boolean> {
  if (loadPromise) return loadPromise;

  loadPromise = new Promise<boolean>((resolve) => {
    if (!IUTE_PUBLIC_KEY) {
      resolve(false);
      return;
    }

    // Load CSS
    const cssLink = document.createElement('link');
    cssLink.rel = 'stylesheet';
    cssLink.href = `${IUTE_BASE}/iutepay.css`;
    document.head.appendChild(cssLink);

    // Load script
    const script = document.createElement('script');
    script.src = `${IUTE_BASE}/iutepay.js`;
    script.async = true;
    script.onload = () => {
      const iute = (window as any).iute;
      if (iute && typeof iute.configure === 'function') {
        try {
          iute.configure(IUTE_PUBLIC_KEY, 'sq');
          resolve(true);
        } catch {
          resolve(false);
        }
      } else {
        resolve(false);
      }
    };
    script.onerror = () => resolve(false);
    document.head.appendChild(script);

    // Timeout: if window.iute is not ready after 8 seconds, resolve false
    setTimeout(() => {
      if (!(window as any).iute) {
        resolve(false);
      }
    }, 8000);
  });

  return loadPromise;
}

/**
 * Opens the IUTE checkout popup.
 * Returns void; callbacks are used for success/failure.
 */
export function iuteCheckout(
  payload: Record<string, unknown>,
  callbacks: { onSuccess?: (result: any) => void; onFailure?: (result: any) => void },
): void {
  const iute = (window as any).iute;
  if (!iute || typeof iute.checkout !== 'function') {
    callbacks.onFailure?.({ error: 'IutePay nuk është i gatshëm.' });
    return;
  }
  console.info('iute.checkout called');
  iute.checkout(payload, {
    onSuccess: (result: any) => {
      console.info('onSuccess');
      callbacks.onSuccess?.(result);
    },
    onFailure: (result: any) => {
      console.info('onFailure');
      callbacks.onFailure?.(result);
    },
  });
}

/**
 * Checks if the iute container is present in the DOM.
 */
export function isIuteContainerPresent(): boolean {
  const container = document.querySelector('.iute-checkout-container');
  console.info('container present', Boolean(container));
  return Boolean(container);
}
