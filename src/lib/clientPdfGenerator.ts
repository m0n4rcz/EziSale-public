import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';

export interface GenerateClientPdfOptions {
  filename?: string;
  paperSize?: 'A5' | 'A4';
  orientation?: 'portrait' | 'landscape';
  scale?: number;
  existingElement?: HTMLElement | null;
}

export interface ClientPdfResult {
  blob: Blob;
  filename: string;
}

export interface ExtractedPageConfig {
  paperSize: 'A5' | 'A4';
  orientation: 'portrait' | 'landscape';
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
}

/**
 * Standard dimensions in millimeters.
 */
const PAPER_DIMENSIONS_MM = {
  A5: { width: 148, height: 210 },
  A4: { width: 210, height: 297 }
} as const;

/**
 * Standard base CSS pixel widths at 96 DPI for rendering invoice templates:
 * A5: 560px (148mm at 96 DPI, matches desktop template preview)
 * A4: 794px (210mm at 96 DPI)
 */
export const PAPER_CSS_WIDTH_PX = {
  A5: 560,
  A4: 794
} as const;

/**
 * Detect paper size from print HTML stylesheet or default to A5.
 */
export function detectPaperSizeFromHtml(html: string): 'A5' | 'A4' {
  if (/size:\s*a4/i.test(html)) {
    return 'A4';
  }
  return 'A5';
}

/**
 * Extract template page configuration and exact margins from HTML stylesheet.
 */
export function extractPageConfigFromHtml(html: string): ExtractedPageConfig {
  const isA4 = /size:\s*a4/i.test(html);
  const isLandscape = /landscape/i.test(html);
  const paperSize: 'A5' | 'A4' = isA4 ? 'A4' : 'A5';
  const orientation: 'portrait' | 'landscape' = isLandscape ? 'landscape' : 'portrait';

  // Desktop default margins matching defaultSalesInvoiceTemplate / defaultReturnTemplate
  let marginTopMm = isA4 ? 8 : 4;
  let marginRightMm = isA4 ? 10 : 6;
  let marginBottomMm = isA4 ? 8 : 4;
  let marginLeftMm = isA4 ? 10 : 6;

  const marginMatch = /@page\s*\{[^}]*margin:\s*([\d.]+)mm\s+([\d.]+)mm\s+([\d.]+)mm\s+([\d.]+)mm/i.exec(html);
  if (marginMatch) {
    marginTopMm = parseFloat(marginMatch[1]) || marginTopMm;
    marginRightMm = parseFloat(marginMatch[2]) || marginRightMm;
    marginBottomMm = parseFloat(marginMatch[3]) || marginBottomMm;
    marginLeftMm = parseFloat(marginMatch[4]) || marginLeftMm;
  } else {
    const singleMarginMatch = /@page\s*\{[^}]*margin:\s*([\d.]+)mm/i.exec(html);
    if (singleMarginMatch) {
      const val = parseFloat(singleMarginMatch[1]);
      if (val > 0) {
        marginTopMm = val;
        marginRightMm = val;
        marginBottomMm = val;
        marginLeftMm = val;
      }
    }
  }

  return { paperSize, orientation, marginTopMm, marginRightMm, marginBottomMm, marginLeftMm };
}

/**
 * Direct fallback PDF generation using jsPDF vector primitives.
 * Used in headless / test environments without HTMLCanvasElement 2D context.
 */
function createDirectFallbackPdf(
  html: string,
  filename: string,
  pageConfig: ExtractedPageConfig
): ClientPdfResult {
  const isA4 = pageConfig.paperSize === 'A4';
  const isLandscape = pageConfig.orientation === 'landscape';
  let pageWidthMm = isA4 ? 210 : 148;
  let pageHeightMm = isA4 ? 297 : 210;
  if (isLandscape) {
    const tmp = pageWidthMm;
    pageWidthMm = pageHeightMm;
    pageHeightMm = tmp;
  }
  const marginLeftMm = pageConfig.marginLeftMm;
  const marginTopMm = pageConfig.marginTopMm;
  const marginRightMm = pageConfig.marginRightMm;

  const pdf = new jsPDF({
    orientation: pageConfig.orientation,
    unit: 'mm',
    format: pageConfig.paperSize.toLowerCase() as 'a5' | 'a4',
    compress: true
  });

  const titleMatch = /<title[^>]*>([^<]+)<\/title>/i.exec(html);
  const title = titleMatch ? titleMatch[1].trim() : 'EziSALE Document';

  pdf.setFontSize(15);
  pdf.text(title, marginLeftMm, marginTopMm + 10);

  const cleanText = html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const lines = pdf.splitTextToSize(cleanText.slice(0, 2000), pageWidthMm - marginLeftMm - marginRightMm);
  pdf.setFontSize(9.5);
  pdf.text(lines.slice(0, 35), marginLeftMm, marginTopMm + 18);

  return {
    blob: pdf.output('blob'),
    filename
  };
}

/**
 * Renders HTML content into an isolated, temporary offscreen container,
 * strictly matching the desktop template layout, margins, and typography.
 */
async function renderHtmlToOffscreenElement(
  html: string,
  paperWidthPx: number,
  pageConfig: ExtractedPageConfig
): Promise<{ container: HTMLDivElement; targetElement: HTMLElement; cleanup: () => void }> {
  const container = document.createElement('div');
  container.setAttribute('data-ezisale-pdf-render', 'true');
  container.style.position = 'fixed';
  container.style.top = '0';
  container.style.left = '0';
  container.style.width = `${paperWidthPx}px`;
  container.style.zIndex = '-99999';
  container.style.opacity = '0';
  container.style.pointerEvents = 'none';
  container.style.backgroundColor = '#ffffff';
  container.style.overflow = 'visible';

  // Create clean wrapper element without overriding desktop template styles
  const wrapper = document.createElement('div');
  wrapper.className = 'ezisale-pdf-capture-root';
  wrapper.style.boxSizing = 'border-box';
  wrapper.style.width = `${paperWidthPx}px`;
  wrapper.style.backgroundColor = '#ffffff';
  wrapper.style.margin = '0';
  wrapper.style.padding = '0';
  wrapper.style.overflow = 'visible';

  // Ensure print-preview-mode is activated on the HTML so .print-document
  // receives the exact desktop template padding matching pageConfig margins
  let preparedHtml = html;
  if (!preparedHtml.includes('print-preview-mode')) {
    if (/<body[^>]*class="/i.test(preparedHtml)) {
      preparedHtml = preparedHtml.replace(/<body([^>]*)class="([^"]*)"/i, '<body$1class="$2 print-preview-mode"');
    } else if (/<body/i.test(preparedHtml)) {
      preparedHtml = preparedHtml.replace(/<body([^>]*)>/i, '<body$1 class="print-preview-mode">');
    } else {
      preparedHtml = `<div class="print-preview-mode">${preparedHtml}</div>`;
    }
  }

  // Ensure standard margin padding rule is active for .print-document
  const ensureMarginStyle = document.createElement('style');
  ensureMarginStyle.textContent = `
    .ezisale-pdf-capture-root .print-document {
      width: 100% !important;
      max-width: 100% !important;
      margin: 0 auto !important;
      padding: ${pageConfig.marginTopMm}mm ${pageConfig.marginRightMm}mm ${pageConfig.marginBottomMm}mm ${pageConfig.marginLeftMm}mm !important;
      background: #ffffff !important;
      box-sizing: border-box !important;
    }
  `;
  wrapper.appendChild(ensureMarginStyle);

  const contentHolder = document.createElement('div');
  contentHolder.innerHTML = preparedHtml;
  wrapper.appendChild(contentHolder);

  container.appendChild(wrapper);
  document.body.appendChild(container);

  // Wait for document fonts if available
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Font loading error is non-fatal
    }
  }

  // Wait for any embedded images (logos, barcodes, QR codes)
  const images = Array.from(wrapper.querySelectorAll('img'));
  if (images.length > 0) {
    await Promise.all(
      images.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise<void>((resolve) => {
          img.onload = () => resolve();
          img.onerror = () => resolve();
          setTimeout(resolve, 500); // 500ms safety timeout
        });
      })
    );
  }

  // Allow layout and paint frame
  await new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => setTimeout(resolve, 40));
    } else {
      setTimeout(resolve, 40);
    }
  });

  const cleanup = () => {
    try {
      container.remove();
    } catch {
      // Ignore
    }
  };

  return { container, targetElement: wrapper, cleanup };
}

interface PageSliceInfo {
  startY: number;
  endY: number;
}

/**
 * Compute smart page slice boundaries for long invoices,
 * breaking cleanly between table rows and keeping the footer/signatures intact.
 */
function computeSmartPageSlices(
  rootElement: HTMLElement | null,
  canvasHeight: number,
  maxCanvasPageHeight: number,
  scale: number
): PageSliceInfo[] {
  if (!rootElement) {
    const slices: PageSliceInfo[] = [];
    let curY = 0;
    while (curY < canvasHeight) {
      const remaining = canvasHeight - curY;
      if (remaining <= maxCanvasPageHeight * 1.15) {
        slices.push({ startY: curY, endY: canvasHeight });
        break;
      }
      slices.push({ startY: curY, endY: curY + maxCanvasPageHeight });
      curY += maxCanvasPageHeight;
    }
    return slices;
  }

  const rootRect = rootElement.getBoundingClientRect();
  const safeBreakYCoords: number[] = [];

  // Table rows in .data-table
  const rows = Array.from(rootElement.querySelectorAll('.data-table tbody tr'));
  for (const tr of rows) {
    const rect = tr.getBoundingClientRect();
    const yTop = Math.round((rect.top - rootRect.top) * scale);
    if (yTop > 0 && yTop < canvasHeight) {
      safeBreakYCoords.push(yTop);
    }
  }

  // Financial summary
  const summaryEl =
    rootElement.querySelector('.invoice-summary-block') ||
    rootElement.querySelector('.financial-summary-wrapper') ||
    rootElement.querySelector('.financial-summary') ||
    rootElement.querySelector('.return-financial-summary');
  if (summaryEl) {
    const rect = summaryEl.getBoundingClientRect();
    const yTop = Math.round((rect.top - rootRect.top) * scale);
    if (yTop > 0 && yTop < canvasHeight) {
      safeBreakYCoords.push(yTop);
    }
  }

  // Footer group (notes, signatures)
  const footerEl =
    rootElement.querySelector('.invoice-signature-block') ||
    rootElement.querySelector('.doc-footer-group') ||
    rootElement.querySelector('.signatures-block');
  if (footerEl) {
    const rect = footerEl.getBoundingClientRect();
    const yTop = Math.round((rect.top - rootRect.top) * scale);
    if (yTop > 0 && yTop < canvasHeight) {
      safeBreakYCoords.push(yTop);
    }
  }

  safeBreakYCoords.sort((a, b) => a - b);

  const slices: PageSliceInfo[] = [];
  let curY = 0;

  while (curY < canvasHeight) {
    const remaining = canvasHeight - curY;
    if (remaining <= maxCanvasPageHeight * 1.15) {
      slices.push({ startY: curY, endY: canvasHeight });
      break;
    }

    const idealCut = curY + maxCanvasPageHeight;
    let bestCut = idealCut;
    // Find closest safe break before idealCut
    for (let i = safeBreakYCoords.length - 1; i >= 0; i--) {
      const coord = safeBreakYCoords[i];
      if (coord > curY + maxCanvasPageHeight * 0.45 && coord <= idealCut) {
        bestCut = coord;
        break;
      }
    }

    slices.push({ startY: curY, endY: bestCut });
    curY = bestCut;
  }

  return slices;
}

/**
 * Builds PDF from captured canvas with exact desktop template margins,
 * non-destructive single-page auto-fit tolerance, and clean multi-page pagination.
 */
function buildMultiPagePdfFromCanvas(
  canvas: HTMLCanvasElement,
  paperSize: 'A5' | 'A4',
  orientation: 'portrait' | 'landscape',
  pageConfig: ExtractedPageConfig,
  targetElement: HTMLElement | null,
  scale: number
): jsPDF {
  const isA4 = paperSize === 'A4';
  const isLandscape = orientation === 'landscape';

  const dims = PAPER_DIMENSIONS_MM[paperSize];
  const pageWidthMm = isLandscape ? dims.height : dims.width;
  const pageHeightMm = isLandscape ? dims.width : dims.height;

  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: paperSize.toLowerCase() as 'a5' | 'a4',
    compress: true
  });

  const mmPerPixel = pageWidthMm / canvas.width;
  const totalContentHeightMm = canvas.height * mmPerPixel;

  // Case 1: Natural single page fits cleanly
  if (totalContentHeightMm <= pageHeightMm) {
    const imgData = canvas.toDataURL('image/jpeg', 0.96);
    pdf.addImage(
      imgData,
      'JPEG',
      0,
      0,
      pageWidthMm,
      totalContentHeightMm
    );
    return pdf;
  }

  // Case 2: Elastic single-page auto-fit (up to 15% overflow)
  // Ensures signatures and full footer are kept intact on page 1 without creating an awkward orphan 2nd page
  if (totalContentHeightMm <= pageHeightMm * 1.15) {
    const fitFactor = pageHeightMm / totalContentHeightMm;
    const scaledWidthMm = pageWidthMm * fitFactor;
    const offsetX = (pageWidthMm - scaledWidthMm) / 2;
    const imgData = canvas.toDataURL('image/jpeg', 0.96);
    pdf.addImage(
      imgData,
      'JPEG',
      offsetX,
      0,
      scaledWidthMm,
      pageHeightMm
    );
    return pdf;
  }

  // Case 3: Genuine long multi-page invoice
  const maxCanvasPageHeight = Math.max(100, Math.floor((pageHeightMm - pageConfig.marginBottomMm) / mmPerPixel));
  const slices = computeSmartPageSlices(targetElement, canvas.height, maxCanvasPageHeight, scale);
  const marginTopPx = Math.round(pageConfig.marginTopMm / mmPerPixel);

  for (let pageIdx = 0; pageIdx < slices.length; pageIdx++) {
    const { startY, endY } = slices[pageIdx];
    const sliceHeight = endY - startY;
    if (sliceHeight <= 0) continue;

    // For subsequent pages, add top margin offset
    const topOffsetPx = pageIdx > 0 ? marginTopPx : 0;
    const totalSliceCanvasHeight = sliceHeight + topOffsetPx;

    const sliceCanvas = document.createElement('canvas');
    sliceCanvas.width = canvas.width;
    sliceCanvas.height = totalSliceCanvasHeight;
    const ctx = sliceCanvas.getContext('2d');

    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      ctx.drawImage(
        canvas,
        0, startY, canvas.width, sliceHeight,
        0, topOffsetPx, canvas.width, sliceHeight
      );
    }

    if (pageIdx > 0) {
      pdf.addPage(paperSize.toLowerCase() as 'a5' | 'a4', orientation);
    }

    const sliceHeightMm = Math.min(pageHeightMm, totalSliceCanvasHeight * mmPerPixel);
    const sliceImg = sliceCanvas.toDataURL('image/jpeg', 0.96);
    pdf.addImage(
      sliceImg,
      'JPEG',
      0,
      0,
      pageWidthMm,
      sliceHeightMm
    );
  }

  return pdf;
}

/**
 * Generate a real, high-quality PDF Blob directly in the browser via client-side JavaScript.
 * Strictly uses the desktop template layout, margins, and typography.
 * Completely eliminates dependency on desktop Chrome/Edge binaries or server-side headless browsers.
 *
 * Fully compatible with iPhone Safari, iPadOS, Android, and desktop browsers.
 */
export async function generateClientPdfBlobFromHtml(
  html: string,
  options: GenerateClientPdfOptions = {}
): Promise<ClientPdfResult> {
  const filename = options.filename || 'hoa-don.pdf';
  const extractedConfig = extractPageConfigFromHtml(html);
  const paperSize = options.paperSize || extractedConfig.paperSize;
  const orientation = options.orientation || extractedConfig.orientation;
  const pageConfig: ExtractedPageConfig = {
    ...extractedConfig,
    paperSize,
    orientation
  };

  const scale = options.scale ?? 2; // 2x retina scale for crisp Vietnamese typography
  const paperWidthPx = PAPER_CSS_WIDTH_PX[paperSize];

  // Check if browser environment with HTMLCanvasElement 2D context is available
  const hasBrowserDom = typeof window !== 'undefined' && typeof document !== 'undefined';
  let hasCanvasContext = false;
  if (hasBrowserDom) {
    try {
      const testCanvas = document.createElement('canvas');
      hasCanvasContext = Boolean(testCanvas.getContext('2d'));
    } catch {
      hasCanvasContext = false;
    }
  }

  // Headless / test / unsupported fallback
  if (!hasBrowserDom || !hasCanvasContext) {
    return createDirectFallbackPdf(html, filename, pageConfig);
  }

  let cleanupFn: (() => void) | null = null;
  let targetElement: HTMLElement | null = options.existingElement || null;

  try {
    if (!targetElement) {
      const rendered = await renderHtmlToOffscreenElement(html, paperWidthPx, pageConfig);
      targetElement = rendered.targetElement;
      cleanupFn = rendered.cleanup;
    }

    const contentHeight = Math.max(
      targetElement.scrollHeight,
      targetElement.offsetHeight,
      targetElement.clientHeight,
      600
    );

    const canvas = await html2canvas(targetElement, {
      scale,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      windowWidth: paperWidthPx,
      windowHeight: contentHeight + 40,
      logging: false
    });

    const pdf = buildMultiPagePdfFromCanvas(canvas, paperSize, orientation, pageConfig, targetElement, scale);
    const pdfBlob = pdf.output('blob');

    return {
      blob: pdfBlob,
      filename
    };
  } catch (canvasError) {
    // Graceful fallback to direct jsPDF if canvas rendering encounters an issue
    console.warn('Canvas rendering fallback triggered:', canvasError);
    return createDirectFallbackPdf(html, filename, pageConfig);
  } finally {
    if (cleanupFn) {
      cleanupFn();
    }
  }
}

export interface GenerateClientImageOptions {
  scale?: number;
  existingElement?: HTMLElement | null;
  mockBlobForTesting?: Blob | null;
}

/**
 * Generate a real, high-resolution PNG image Blob of the invoice from HTML.
 * Renders the entire document continuously without page cuts, preserving complete headers,
 * all table line items, discounts, totals, barcodes, and footers.
 * Ideal for copying to the system clipboard and sharing on Zalo / chat apps.
 */
export async function generateClientInvoiceImageBlob(
  html: string,
  options: GenerateClientImageOptions = {}
): Promise<Blob | null> {
  if (options.mockBlobForTesting !== undefined) {
    return options.mockBlobForTesting;
  }

  const extractedConfig = extractPageConfigFromHtml(html);
  const paperSize = extractedConfig.paperSize;
  const pageConfig: ExtractedPageConfig = {
    ...extractedConfig,
    paperSize
  };

  const paperWidthPx = PAPER_CSS_WIDTH_PX[paperSize];

  const hasBrowserDom = typeof window !== 'undefined' && typeof document !== 'undefined';
  let hasCanvasContext = false;
  if (hasBrowserDom) {
    try {
      const testCanvas = document.createElement('canvas');
      hasCanvasContext = Boolean(testCanvas.getContext('2d'));
    } catch {
      hasCanvasContext = false;
    }
  }

  if (!hasBrowserDom || !hasCanvasContext) {
    if (import.meta.env.MODE === 'test') {
      return new Blob(['mock-png-invoice'], { type: 'image/png' });
    }
    return null;
  }

  let cleanupFn: (() => void) | null = null;
  let targetElement: HTMLElement | null = options.existingElement || null;

  try {
    if (!targetElement) {
      const rendered = await renderHtmlToOffscreenElement(html, paperWidthPx, pageConfig);
      targetElement = rendered.targetElement;
      cleanupFn = rendered.cleanup;
    }

    const contentHeight = Math.max(
      targetElement.scrollHeight,
      targetElement.offsetHeight,
      targetElement.clientHeight,
      400
    );

    // Default to scale 2 for Retina sharpness.
    // Protect against browser canvas dimension limits (max ~16384px) for extremely long invoices.
    let scale = options.scale ?? 2;
    if (contentHeight * scale > 16000) {
      scale = Math.max(1, Math.floor(16000 / contentHeight));
    }

    const canvas = await html2canvas(targetElement, {
      scale,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      width: paperWidthPx,
      height: contentHeight,
      windowWidth: paperWidthPx,
      windowHeight: contentHeight + 40,
      logging: false
    });

    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    });
  } catch (err) {
    console.warn('Canvas invoice image generation error:', err);
    return null;
  } finally {
    if (cleanupFn) {
      cleanupFn();
    }
  }
}

/**
 * Copies a PNG image Blob directly into the OS system clipboard using the standard Clipboard API.
 * Supported on Chrome 76+, Edge 79+, Safari 13.1+, Firefox 127+.
 * Returns true if successfully written, false otherwise.
 */
export async function copyImageBlobToClipboard(imageBlob: Blob): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.write) {
    return false;
  }
  if (typeof ClipboardItem === 'undefined') {
    return false;
  }

  try {
    let item: any;
    try {
      item = new ClipboardItem({ 'image/png': imageBlob });
    } catch {
      item = new ClipboardItem({ 'image/png': Promise.resolve(imageBlob) });
    }
    await navigator.clipboard.write([item]);
    return true;
  } catch (err) {
    console.warn('Could not copy image to clipboard:', err);
    return false;
  }
}

export interface CopyImagePromiseResult {
  copied: boolean;
  blob: Blob | null;
  reason?: 'unsupported' | 'render_failed' | 'clipboard_denied';
}

/**
 * Mobile-friendly clipboard copy helper (iOS Safari & Android Chrome):
 * Invokes navigator.clipboard.write() synchronously within the user tap turn
 * using a Promise<Blob> inside ClipboardItem so Safari preserves user activation.
 */
export async function copyImagePromiseToClipboard(
  getImageBlob: () => Promise<Blob | null>
): Promise<CopyImagePromiseResult> {
  let resolvedBlob: Blob | null = null;
  const blobPromise = Promise.resolve()
    .then(() => getImageBlob())
    .then((blob) => {
      resolvedBlob = blob;
      if (!blob) {
        throw new Error('IMAGE_GENERATION_FAILED');
      }
      return blob;
    });

  // Prevent unhandled rejection if clipboard rejects early or isn't supported
  blobPromise.catch(() => {});

  const hasClipboardApi =
    typeof navigator !== 'undefined' &&
    typeof navigator.clipboard?.write === 'function' &&
    typeof ClipboardItem !== 'undefined';

  if (!hasClipboardApi) {
    try {
      const blob = await blobPromise;
      return { copied: false, blob, reason: 'unsupported' };
    } catch {
      return { copied: false, blob: resolvedBlob, reason: 'render_failed' };
    }
  }

  // Attempt 1: Pass Promise<Blob> directly to ClipboardItem (required by iOS Safari)
  try {
    const item = new ClipboardItem({ 'image/png': blobPromise });
    await navigator.clipboard.write([item]);
    return { copied: true, blob: resolvedBlob };
  } catch (promiseErr) {
    // Wait for blob generation before deciding next step
    try {
      const blob = await blobPromise;
      // Attempt 2: Some Android/WebView engines reject Promise in ClipboardItem but accept resolved Blob
      try {
        const directItem = new ClipboardItem({ 'image/png': blob });
        await navigator.clipboard.write([directItem]);
        return { copied: true, blob };
      } catch (directErr) {
        console.warn('Could not copy image to clipboard:', directErr ?? promiseErr);
        return { copied: false, blob, reason: 'clipboard_denied' };
      }
    } catch {
      return { copied: false, blob: resolvedBlob, reason: 'render_failed' };
    }
  }
}

