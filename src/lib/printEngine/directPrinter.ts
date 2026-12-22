/**
 * Browser Print Utility with iOS Safari and Cross-Platform Safety
 * Uses in-page @media print mount on iOS Safari and mobile devices to prevent
 * screenshot captures and ensure full-fidelity vector AirPrint documents.
 * Uses isolated iframe on desktop environments.
 */

let activePrintIframe: HTMLIFrameElement | null = null;
let printQueueTail: Promise<void> = Promise.resolve();

export function isIosDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isIpadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return isIos || isIpadOs;
}

export function isMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua) || window.innerWidth < 768;
}

export function getOrCreatePrintMount(): HTMLElement {
  if (typeof document === 'undefined') {
    throw new Error('Printing is only supported in browser environment');
  }

  let mount = document.getElementById('ezisale-print-mount');
  if (!mount) {
    mount = document.createElement('div');
    mount.id = 'ezisale-print-mount';
    document.body.appendChild(mount);
  }
  return mount;
}

export function getOrCreatePrintIframe(): HTMLIFrameElement {
  if (typeof document === 'undefined') {
    throw new Error('Printing is only supported in browser environment');
  }

  const existing = document.getElementById('ezisale-direct-print-frame') as HTMLIFrameElement | null;
  if (existing && existing.parentElement) {
    return existing;
  }

  const iframe = document.createElement('iframe');
  iframe.id = 'ezisale-direct-print-frame';
  iframe.style.position = 'fixed';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = 'none';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.zIndex = '-9999';

  document.body.appendChild(iframe);
  activePrintIframe = iframe;
  return iframe;
}

/**
 * On iOS Safari / Mobile:
 * Renders into an in-page @media print mount and triggers window.print().
 * In @media print, all app shell UI is hidden, and only the print mount is visible.
 * This guarantees iOS AirPrint renders the full multi-page document with exact tables,
 * totals, and typography, instead of a viewport screenshot.
 */
function performMountPrint(htmlContent: string): Promise<void> {
  return new Promise<void>((resolve) => {
    const mount = getOrCreatePrintMount();
    const originalTitle = document.title;
    const titleMatch = htmlContent.match(/<title>([^<]*)<\/title>/i);
    if (titleMatch?.[1]) {
      document.title = titleMatch[1];
    }

    mount.innerHTML = htmlContent;

    let finished = false;
    const cleanup = () => {
      if (finished) return;
      finished = true;
      mount.innerHTML = '';
      document.title = originalTitle;
      window.removeEventListener('afterprint', cleanup);
      resolve();
    };

    window.addEventListener('afterprint', cleanup);

    const triggerPrint = () => {
      try {
        window.print();
      } catch {
        cleanup();
      }
    };

    if (document.fonts && document.fonts.ready) {
      Promise.race([
        document.fonts.ready,
        new Promise<void>((r) => setTimeout(r, 1000))
      ])
        .then(() => setTimeout(triggerPrint, 120))
        .catch(() => setTimeout(triggerPrint, 120));
    } else {
      setTimeout(triggerPrint, 120);
    }

    // Fallback cleanup if afterprint does not fire on iOS
    setTimeout(cleanup, 45000);
  });
}

/**
 * On Desktop:
 * Injects HTML into isolated hidden iframe so printing does not disrupt desktop tabs.
 */
async function performIframePrint(htmlContent: string): Promise<void> {
  const iframe = getOrCreatePrintIframe();
  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    throw new Error('Unable to access print frame context');
  }

  return new Promise<void>((resolve, reject) => {
    try {
      doc.open();
      doc.write(htmlContent);
      doc.close();

      const triggerPrint = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          resolve();
        } catch (printError) {
          reject(printError);
        }
      };

      if (doc.fonts && doc.fonts.ready) {
        Promise.race([
          doc.fonts.ready,
          new Promise<void>((fontTimeoutResolve) => setTimeout(fontTimeoutResolve, 3000))
        ]).then(() => {
          setTimeout(triggerPrint, 50);
        }).catch(() => {
          triggerPrint();
        });
      } else {
        setTimeout(triggerPrint, 50);
      }
    } catch (err) {
      reject(err);
    }
  });
}

async function performPrint(htmlContent: string): Promise<void> {
  if (typeof window === 'undefined') return;

  if (isIosDevice() || isMobileDevice()) {
    return performMountPrint(htmlContent);
  }

  try {
    return await performIframePrint(htmlContent);
  } catch {
    return performMountPrint(htmlContent);
  }
}

export function printHtmlDirectly(htmlContent: string): Promise<void> {
  const job = printQueueTail.then(
    () => performPrint(htmlContent),
    () => performPrint(htmlContent)
  );
  printQueueTail = job.catch(() => {});
  return job;
}
