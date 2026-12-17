/** How the counter prints the boleta or factura when a sale is charged. */
export type PrintFormat = 'ticket' | 'pdf' | 'none';

export const printFormats: { value: PrintFormat; label: string }[] = [
  { value: 'ticket', label: 'Ticket' },
  { value: 'pdf', label: 'A4' },
  { value: 'none', label: 'No imprimir' },
];

const STORAGE_KEY = 'syscon.printFormat';

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const localStore = (): Store | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** The format this counter used last: a store with a thermal printer keeps using it. */
export function savedPrintFormat(store: Store | null = localStore()): PrintFormat {
  try {
    const value = store?.getItem(STORAGE_KEY);
    return value === 'pdf' || value === 'none' ? value : 'ticket';
  } catch {
    return 'ticket';
  }
}

export function savePrintFormat(format: PrintFormat, store: Store | null = localStore()) {
  try {
    store?.setItem(STORAGE_KEY, format);
  } catch {
    /* without storage the choice simply is not remembered */
  }
}

/**
 * Opens the browser's print window for a PDF: it downloads the file and loads it in a hidden frame
 * of this same page, so no tab or extra window is opened. Resolves once printing was started.
 */
export async function printPdf(url: string): Promise<void> {
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error('No se pudo obtener el comprobante para imprimir.');
  const objectUrl = URL.createObjectURL(await response.blob());
  document.getElementById('print-frame')?.remove();
  const frame = document.createElement('iframe');
  frame.id = 'print-frame';
  frame.title = 'Comprobante para imprimir';
  // Off screen but with a real size: Chrome prints a hidden or 0×0 PDF frame blank.
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:800px;height:1000px;border:0';
  frame.setAttribute('aria-hidden', 'true');
  await new Promise<void>((resolve, reject) => {
    frame.onload = () => {
      // The PDF viewer finishes loading a moment after the frame does.
      window.setTimeout(() => {
        try {
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
          resolve();
        } catch (e) {
          reject(e);
        }
      }, 400);
    };
    frame.src = objectUrl;
    document.body.appendChild(frame);
  });
  // The frame stays until the next print: removing it at once would cancel the print window.
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}
