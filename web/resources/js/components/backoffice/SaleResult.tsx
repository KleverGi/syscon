import { useState } from 'react';
import { Link } from 'react-router-dom';
import { invoiceStatusLabels, invoiceTypeLabel, taxPercent } from '../../lib/billing';
import { formatDateTime, shortId, statusLabel } from '../../lib/orders';
import { paymentMethodLabel } from '../../lib/sales';
import { money } from '../../state';
import type { StoreSale, Invoice } from '../../types';
import { CheckIcon, ReceiptIcon } from '../icons';
import { ErrorBox } from '../../ui';
import { PrintReceiptDialog } from './PrintReceiptDialog';

/** Outcome of a direct sale, like a ticket: total, what was sold and the receipt (or none). */
export function SaleResult({
  sale,
  invoice,
  invoiceError,
  change,
  noReceipt = false,
  onNew,
}: {
  sale: StoreSale;
  invoice: Invoice | null;
  invoiceError: string;
  change: number;
  /** The customer did not want a boleta or factura. */
  noReceipt?: boolean;
  onNew: () => void;
}) {
  const method = paymentMethodLabel(sale.payment?.provider ?? '');
  const units = sale.details.reduce((sum, line) => sum + line.quantity, 0);
  const accepted = invoice?.status === 'ACCEPTED';
  // A boleta or factura is handed to the customer: the print window opens on its own.
  const [printing, setPrinting] = useState(Boolean(invoice));

  return (
    <section className="bo-card sale-done" aria-labelledby="sale-done-title">
      <header className="sale-done-head">
        <span className="sale-done-check" aria-hidden="true">
          <CheckIcon size={28} />
        </span>
        <div>
          <h2 id="sale-done-title">Venta registrada</h2>
          <p>
            Cobrada con {method.toLowerCase()} y entregada
            {sale.createdAt && ` · ${formatDateTime(sale.createdAt)}`}
          </p>
        </div>
        <strong className="sale-done-total">{money(Number(sale.total))}</strong>
      </header>

      <dl className="sale-done-facts">
        <div>
          <dt>Pedido</dt>
          <dd>{shortId(sale.id)}</dd>
        </div>
        <div>
          <dt>Medio de pago</dt>
          <dd>{method}</dd>
        </div>
        {change > 0 && (
          <div className="is-change">
            <dt>Vuelto</dt>
            <dd>{money(change)}</dd>
          </div>
        )}
        {sale.taxes && (
          <>
            <div>
              <dt>Op. gravada</dt>
              <dd>{money(Number(sale.taxes.taxableAmount))}</dd>
            </div>
            <div>
              <dt>IGV ({taxPercent(sale.taxes.rate)})</dt>
              <dd>{money(Number(sale.taxes.taxAmount))}</dd>
            </div>
          </>
        )}
      </dl>

      <div className="sale-done-lines">
        <h3>
          Productos <span>{units === 1 ? '1 unidad' : `${units} unidades`}</span>
        </h3>
        <ul>
          {sale.details.map((line) => (
            <li key={line.productId}>
              <span>
                {line.name}
                <small>
                  {line.quantity} × {money(Number(line.unitPrice))}
                </small>
              </span>
              <strong>
                {money(Number(line.lineTotal ?? Number(line.unitPrice) * line.quantity))}
              </strong>
            </li>
          ))}
        </ul>
      </div>

      <div
        className={`sale-done-receipt${accepted ? ' is-ok' : noReceipt ? ' is-none' : ''}`}
        role="status"
      >
        <ReceiptIcon size={20} />
        {invoice ? (
          <span>
            <strong>
              {invoiceTypeLabel(invoice.type)} {invoice.serialNumber}
            </strong>
            {statusLabel(invoiceStatusLabels, invoice.status)}
            {invoice.sunatDescription && ` — ${invoice.sunatDescription}`}
            {invoice.error && ` — ${invoice.error}`}
          </span>
        ) : noReceipt ? (
          <span>
            <strong>Sin comprobante</strong>
            Si el cliente lo pide después, emítelo desde Comprobantes.
          </span>
        ) : (
          <span>
            <strong>Comprobante pendiente</strong>
            Emítelo desde Comprobantes.
          </span>
        )}
        {invoice && (
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setPrinting(true)}
          >
            Imprimir
          </button>
        )}
      </div>
      {invoiceError && (
        <ErrorBox
          message={`La venta se registró, pero el comprobante no: ${invoiceError}. Puedes emitirlo desde Comprobantes.`}
        />
      )}

      {invoice && printing && (
        <PrintReceiptDialog invoice={invoice} onClose={() => setPrinting(false)} />
      )}

      <div className="sale-done-actions">
        <Link className="button button-secondary" to={`/admin/pedidos?id=${sale.id}`}>
          Ver pedido
        </Link>
        {!invoice && (
          <Link className="button button-secondary" to={`/admin/facturacion?pedido=${sale.id}`}>
            Emitir comprobante
          </Link>
        )}
        <button type="button" className="button button-primary" onClick={onNew}>
          Nueva venta
        </button>
      </div>
    </section>
  );
}
