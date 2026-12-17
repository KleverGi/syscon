import { useEffect, useRef, useState } from 'react';
import { invoiceFileUrl, invoiceTypeLabel } from '../../lib/billing';
import type { Invoice } from '../../types';
import { CloseIcon, ReceiptIcon } from '../icons';

export type PrintFormat = 'pdf' | 'ticket';

const STORAGE_KEY = 'syscon.printFormat';

const formats: { value: PrintFormat; title: string; text: string }[] = [
  { value: 'ticket', title: 'Ticket', text: 'Impresora térmica de 80 mm' },
  { value: 'pdf', title: 'A4', text: 'Hoja completa, impresora común' },
];

/** The format this counter printed last: a store with a thermal printer keeps using it. */
export function savedPrintFormat(): PrintFormat {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'pdf' ? 'pdf' : 'ticket';
  } catch {
    return 'ticket';
  }
}

/**
 * Prints a document with the browser's print window: it downloads the PDF and loads it in a hidden
 * frame of this same page, so no new tab is needed. Resolves once the print window was opened.
 */
export async function printPdf(url: string): Promise<void> {
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error('No se pudo obtener el comprobante para imprimir.');
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  document.getElementById('print-frame')?.remove();
  const frame = document.createElement('iframe');
  frame.id = 'print-frame';
  frame.title = 'Comprobante para imprimir';
  frame.style.cssText =
    'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  await new Promise<void>((resolve, reject) => {
    frame.onload = () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
        resolve();
      } catch (e) {
        reject(e);
      }
    };
    frame.src = objectUrl;
    document.body.appendChild(frame);
  });
  // The frame stays until the next print: removing it at once would cancel the print window.
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

/**
 * Window shown when a direct sale ends with a boleta or factura: the seller picks A4 or ticket and
 * prints it to hand it to the customer.
 */
export function PrintReceiptDialog({
  invoice,
  onClose,
}: {
  invoice: Invoice;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [format, setFormat] = useState<PrintFormat>(savedPrintFormat);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => element?.close();
  }, []);

  const print = async () => {
    setBusy(true);
    setError('');
    try {
      localStorage.setItem(STORAGE_KEY, format);
    } catch {
      /* without storage the choice simply is not remembered */
    }
    try {
      await printPdf(invoiceFileUrl(invoice.id, format));
      onClose();
    } catch (e) {
      setError((e as Error).message || 'No se pudo imprimir. Abre el PDF e imprímelo desde ahí.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      className="print-dialog"
      aria-labelledby="print-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className="print-dialog-head">
        <ReceiptIcon size={22} />
        <div>
          <h2 id="print-dialog-title">Imprimir comprobante</h2>
          <p>
            {invoiceTypeLabel(invoice.type)} {invoice.serialNumber}
          </p>
        </div>
        <button type="button" className="print-dialog-close" aria-label="Cerrar" onClick={onClose}>
          <CloseIcon />
        </button>
      </header>
      <div className="print-dialog-options" role="radiogroup" aria-label="Formato de impresión">
        {formats.map((item) => (
          <button
            key={item.value}
            type="button"
            role="radio"
            aria-checked={format === item.value}
            className={`print-format is-${item.value}${format === item.value ? ' is-checked' : ''}`}
            onClick={() => setFormat(item.value)}
            onDoubleClick={() => {
              setFormat(item.value);
              void print();
            }}
          >
            <span className="print-format-sheet" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <strong>{item.title}</strong>
            <small>{item.text}</small>
          </button>
        ))}
      </div>
      {error && (
        <p className="print-dialog-error" role="alert">
          {error}
        </p>
      )}
      <footer className="print-dialog-actions">
        <a
          className="button button-secondary"
          href={invoiceFileUrl(invoice.id, format)}
          target="_blank"
          rel="noopener"
        >
          Abrir PDF
        </a>
        <button type="button" className="button button-secondary" onClick={onClose}>
          Ahora no
        </button>
        <button
          type="button"
          className="button button-primary"
          onClick={() => void print()}
          disabled={busy}
          autoFocus
        >
          {busy ? 'Preparando…' : 'Imprimir'}
        </button>
      </footer>
    </dialog>
  );
}
