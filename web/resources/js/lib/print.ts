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

/** Pixels of the browser (96 per inch) to millimetres. */
const toMm = (px: number) => (px * 25.4) / 96;

/**
 * Prints the 80 mm ticket fitted to the roll: the ticket comes as a page, its height is measured
 * here and the paper is set to exactly 80 mm × that height with no margins. Chrome honours that
 * size (a PDF, instead, is placed on the printer's default paper, usually A4).
 */
export async function printTicket(url: string): Promise<void> {
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error('No se pudo obtener el ticket para imprimir.');
  const html = await response.text();
  document.getElementById('print-frame')?.remove();
  const frame = document.createElement('iframe');
  frame.id = 'print-frame';
  frame.title = 'Ticket para imprimir';
  frame.setAttribute('aria-hidden', 'true');
  // Off screen, 80 mm wide so the ticket lays out as it will print.
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:80mm;height:2000px;border:0';
  await new Promise<void>((resolve, reject) => {
    frame.onload = () => {
      try {
        const doc = frame.contentDocument;
        const win = frame.contentWindow;
        if (!doc || !win) throw new Error('No se pudo preparar el ticket.');
        const images = Array.from(doc.images).map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise((done) => (img.onload = img.onerror = done)),
        );
        void Promise.all(images).then(() => {
          const height = Math.ceil(toMm(doc.body.getBoundingClientRect().height)) + 4;
          const page = doc.createElement('style');
          page.textContent = `@page { size: 80mm ${height}mm; margin: 0; }`;
          doc.head.appendChild(page);
          win.focus();
          win.print();
          resolve();
        }, reject);
      } catch (e) {
        reject(e);
      }
    };
    frame.srcdoc = html;
    document.body.appendChild(frame);
  });
}
