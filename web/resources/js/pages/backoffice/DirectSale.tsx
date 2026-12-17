import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CustomerPicker } from '../../components/backoffice/CustomerPicker';
import { PaymentLogo } from '../../components/checkout/PaymentLogo';
import { CardIcon, CashIcon, CheckIcon, SearchIcon } from '../../components/icons';
import { ProductImage } from '../../components/ProductImage';
import { QuantityStepper } from '../../components/shared/QuantityStepper';
import {
  billingPayload,
  invoiceFileUrl,
  invoiceStatusLabels,
  invoiceTypeLabel,
} from '../../lib/billing';
import { addToCart, cartTotal, setCartQuantity } from '../../lib/cart';
import { matchesQuery } from '../../lib/catalog';
import {
  printFormats,
  printPdf,
  printTicket,
  savePrintFormat,
  savedPrintFormat,
} from '../../lib/print';
import type { PrintFormat } from '../../lib/print';
import {
  cashChange,
  counterBilling,
  paymentConfirmations,
  paymentError,
  paymentMethods,
  type CounterBilling,
  type CounterReceipt,
  type SalePayment,
} from '../../lib/sales';
import { statusLabel } from '../../lib/orders';
import { api } from '../../services/api';
import { money } from '../../state';
import type { CartLine, CustomerMatch, Invoice, Product, StoreSale } from '../../types';
import { useData, ErrorBox, Loading } from '../../ui';

const payIcons: Record<SalePayment['method'], ReactNode> = {
  CASH: <CashIcon size={20} />,
  CARD: <CardIcon size={20} />,
  YAPE: <PaymentLogo brand="YAPE" size={28} />,
  PLIN: <PaymentLogo brand="PLIN" size={28} />,
  TRANSFER: <PaymentLogo brand="TRANSFER" size={28} />,
};
const shortLabels: Record<SalePayment['method'], string> = {
  CASH: 'Efectivo',
  CARD: 'Tarjeta',
  YAPE: 'Yape',
  PLIN: 'Plin',
  TRANSFER: 'Transf.',
};
const receipts: { value: CounterReceipt; label: string }[] = [
  { value: 'BOLETA', label: 'Boleta' },
  { value: 'FACTURA', label: 'Factura' },
  { value: 'NONE', label: 'Ninguno' },
];
/** Bills the customer usually pays with, for a one-tap "received" amount. */
const bills = [10, 20, 50, 100, 200];

const emptyBilling: CounterBilling = { receipt: 'BOLETA', document: '', name: '', address: '' };
const emptyPayment: SalePayment = { method: 'CASH', reference: '', received: '' };

type Done = {
  sale: StoreSale;
  invoice: Invoice | null;
  invoiceError: string;
  printError: string;
  change: number;
};

/** The sale just charged, kept on screen while the next one starts: change, receipt, reprint. */
function LastSale({ done, onPrint }: { done: Done; onPrint: (format: 'ticket' | 'pdf') => void }) {
  const { sale, invoice, invoiceError, printError, change } = done;
  return (
    <div className="pos-done" role="status">
      <p className="pos-done-head">
        <CheckIcon size={18} />
        <strong>Venta registrada · {money(Number(sale.total))}</strong>
        {change > 0 && <span className="pos-done-change">Vuelto {money(change)}</span>}
      </p>
      {invoice ? (
        <p>
          {invoiceTypeLabel(invoice.type)} {invoice.serialNumber} ·{' '}
          {statusLabel(invoiceStatusLabels, invoice.status)}
          {invoice.error && ` — ${invoice.error}`}
        </p>
      ) : invoiceError ? (
        <p className="pos-done-warn">
          La venta se registró, pero el comprobante no: {invoiceError}{' '}
          <Link to={`/admin/facturacion?pedido=${sale.id}`}>Emitirlo</Link>
        </p>
      ) : (
        <p>Sin comprobante</p>
      )}
      {printError && <p className="pos-done-warn">{printError}</p>}
      <p className="pos-done-actions">
        {invoice && (
          <>
            <button type="button" className="link-button" onClick={() => onPrint('ticket')}>
              Reimprimir ticket
            </button>
            <button type="button" className="link-button" onClick={() => onPrint('pdf')}>
              Imprimir A4
            </button>
          </>
        )}
        <Link to={`/admin/pedidos?id=${sale.id}`}>Ver pedido</Link>
      </p>
    </div>
  );
}

/**
 * Counter sale in a single screen, like a cash register: a tap (or the code + Enter, also from a
 * barcode scanner) adds a product, and "Cobrar" charges, issues the receipt and prints it in the
 * format this counter uses. The screen is then ready for the next customer, with the change of the
 * last sale still in view. Price, stock and IGV are always checked by the platform.
 */
export function DirectSale() {
  const catalog = useData(api.products, [], { keepPreviousData: true });
  const cash = useData(api.cashCurrent);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [lines, setLines] = useState<CartLine[]>([]);
  const [billing, setBilling] = useState<CounterBilling>(emptyBilling);
  const [customer, setCustomer] = useState<CustomerMatch | null>(null);
  const [payment, setPayment] = useState<SalePayment>(emptyPayment);
  const [print, setPrint] = useState<PrintFormat>(savedPrintFormat);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  // One key per sale: a retry after a network error does not charge twice.
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());

  const total = cartTotal(lines);
  const cashOpen = cash.data?.status === 'OPEN';
  const products = (catalog.data ?? []).filter((p) => p.active);
  const matches = products
    .filter((p) => matchesQuery(p, query))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const inSale = (id: string) => lines.find((line) => line.product.id === id)?.quantity ?? 0;
  const bill = counterBilling(billing, total);
  const payError = lines.length ? paymentError(payment, total) : null;
  const change = payment.method === 'CASH' ? cashChange(payment.received, total) : 0;

  useEffect(() => search.current?.focus(), []);

  const add = (product: Product) => {
    if (product.stock - inSale(product.id) < 1) return;
    setLines((current) => addToCart(current, product, 1));
    setDone(null);
    setError('');
  };

  /** Enter in the search: the product with that exact code, or the only match, goes in. */
  const addFromSearch = () => {
    const code = query.trim().toUpperCase();
    if (!code) return;
    const exact = products.find((p) => p.sku.toUpperCase() === code);
    const pick = exact ?? (matches.length === 1 ? matches[0] : null);
    if (!pick) return setError(matches.length ? 'Hay varios productos: elige uno.' : '');
    add(pick);
    setQuery('');
  };

  const pickCustomer = (picked: CustomerMatch | null) => {
    setCustomer(picked);
    if (!picked) return;
    const ruc = picked.documentType === 'RUC';
    setBilling((current) => ({
      ...current,
      receipt: current.receipt === 'NONE' ? 'NONE' : ruc ? 'FACTURA' : 'BOLETA',
      document: picked.documentNumber ?? '',
      name: ruc ? '' : (picked.name ?? ''),
    }));
  };

  const setDocument = async (document: string) => {
    setBilling((current) => ({ ...current, document }));
    // A RUC fills the company name and fiscal address from SUNAT's registry.
    const ruc = document.replace(/\s+/g, '');
    if (billing.receipt === 'FACTURA' && /^\d{11}$/.test(ruc)) {
      try {
        const info = await api.lookupRuc(ruc);
        if (info.found && info.name)
          setBilling((current) =>
            current.document.replace(/\s+/g, '') === ruc
              ? { ...current, name: info.name ?? '', address: info.address ?? '' }
              : current,
          );
      } catch {
        /* the seller types the name */
      }
    }
  };

  const printInvoice = async (invoice: Invoice, format: 'ticket' | 'pdf') => {
    try {
      // The ticket prints as a page fitted to the 80 mm roll; A4 as the PDF.
      if (format === 'ticket') await printTicket(invoiceFileUrl(invoice.id, 'receipt'));
      else await printPdf(invoiceFileUrl(invoice.id, 'pdf'));
      setDone((current) => current && { ...current, printError: '' });
    } catch (e) {
      setDone(
        (current) =>
          current && {
            ...current,
            printError: `${(e as Error).message || 'No se pudo imprimir.'} Usa "Reimprimir".`,
          },
      );
    }
  };

  /** Charges the sale: pressing "Cobrar" is the seller's confirmation that the money arrived. */
  const charge = async () => {
    if (busy) return;
    setTried(true);
    setError('');
    if (!lines.length) return setError('Agrega al menos un producto.');
    if (!cashOpen) return setError('Abre tu caja antes de cobrar.');
    if (payError || Object.keys(bill.errors).length) return;
    setBusy(true);
    try {
      const billingData = bill.form ? billingPayload(bill.form) : null;
      const sale = await api.createSale({
        items: lines.map((line) => ({ productId: line.product.id, quantity: line.quantity })),
        customerId: customer?.id ?? null,
        billing: billingData,
        payment: {
          method: payment.method,
          reference: payment.method === 'CASH' ? null : payment.reference.trim(),
          confirmed: true,
        },
        idempotencyKey: attempt,
      });
      let invoice: Invoice | null = null;
      let invoiceError = '';
      if (billingData) {
        try {
          const draft = await api.createInvoice({
            orderId: sale.id,
            type: billingData.type,
            series: null,
            customerDocumentType: billingData.documentType,
            customerDocumentNumber: billingData.documentNumber,
            customerName: billingData.name,
            referencedSerialNumber: null,
          });
          invoice = draft.status === 'ACCEPTED' ? draft : await api.submitInvoice(draft.id);
        } catch (e) {
          invoiceError = (e as Error).message;
        }
      }
      setDone({ sale, invoice, invoiceError, printError: '', change });
      // Ready for the next customer.
      setLines([]);
      setBilling(emptyBilling);
      setCustomer(null);
      setPayment(emptyPayment);
      setTried(false);
      setQuery('');
      setAttempt(crypto.randomUUID());
      catalog.reload();
      cash.reload();
      search.current?.focus();
      if (invoice && print !== 'none') void printInvoice(invoice, print);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const choosePrint = (format: PrintFormat) => {
    setPrint(format);
    savePrintFormat(format);
  };

  return (
    <div
      className="pos"
      onKeyDown={(event) => {
        // F9 or Ctrl+Enter charges from anywhere on the screen.
        if (event.key === 'F9' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
          event.preventDefault();
          void charge();
        }
      }}
    >
      <section className="bo-card pos-catalog" aria-label="Productos">
        <label className="pos-search">
          <SearchIcon size={18} />
          <span className="visually-hidden">Buscar producto</span>
          <input
            ref={search}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                addFromSearch();
              }
            }}
            placeholder="Buscar o escanear código y Enter"
            autoComplete="off"
          />
        </label>
        {catalog.loading && !catalog.data ? (
          <Loading />
        ) : catalog.error && !catalog.data ? (
          <ErrorBox message={catalog.error} retry={catalog.reload} />
        ) : matches.length ? (
          <ul className="pos-products">
            {matches.map((product) => {
              const left = product.stock - inSale(product.id);
              return (
                <li key={product.id}>
                  <button
                    type="button"
                    onClick={() => add(product)}
                    disabled={left < 1}
                    title={`Agregar ${product.name}`}
                  >
                    {inSale(product.id) > 0 && (
                      <span className="pos-product-count">{inSale(product.id)}</span>
                    )}
                    <span className="pos-product-image">
                      <ProductImage product={product} badge={false} />
                    </span>
                    <span className="pos-product-name">{product.name}</span>
                    <span className="pos-product-foot">
                      <strong>{money(Number(product.price))}</strong>
                      <small className={left < 1 ? 'is-out' : undefined}>
                        {left < 1 ? 'Sin stock' : `${left} disp.`}
                      </small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="muted">No hay productos con esa búsqueda.</p>
        )}
      </section>

      <section className="bo-card pos-ticket" aria-label="Venta">
        {cash.error ? (
          <ErrorBox message="No pudimos comprobar el estado de la caja." retry={cash.reload} />
        ) : (
          !cash.loading &&
          !cashOpen && (
            <p className="notice error" role="alert">
              Tu caja está cerrada: ábrela en <Link to="/admin/caja">Caja</Link> para cobrar.
            </p>
          )
        )}
        {done && (
          <LastSale
            done={done}
            onPrint={(format) => done.invoice && void printInvoice(done.invoice, format)}
          />
        )}

        <div className="pos-lines-head">
          <h2>Venta</h2>
          {lines.length > 0 && (
            <button type="button" className="link-button" onClick={() => setLines([])}>
              Vaciar
            </button>
          )}
        </div>
        {lines.length ? (
          <ul className="pos-lines">
            {lines.map((line) => (
              <li key={line.product.id}>
                <span className="pos-line-name">
                  {line.product.name}
                  <small>{money(Number(line.product.price))} c/u</small>
                </span>
                <QuantityStepper
                  label={`Cantidad de ${line.product.name}`}
                  value={line.quantity}
                  min={0}
                  max={Math.max(1, line.product.stock)}
                  onChange={(value) =>
                    setLines((current) => setCartQuantity(current, line.product.id, value))
                  }
                />
                <strong>{money(Number(line.product.price) * line.quantity)}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted pos-empty">Toca un producto para agregarlo.</p>
        )}
        <p className="pos-total">
          <span>Total</span>
          <strong>{money(total)}</strong>
        </p>

        <div className="pos-row">
          <span className="pos-label">Comprobante</span>
          <div className="pos-segment" role="radiogroup" aria-label="Comprobante">
            {receipts.map((item) => (
              <button
                key={item.value}
                type="button"
                role="radio"
                aria-checked={billing.receipt === item.value}
                onClick={() => setBilling((current) => ({ ...current, receipt: item.value }))}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        {billing.receipt !== 'NONE' && (
          <div className="pos-billing">
            <label className="field">
              {billing.receipt === 'FACTURA' ? 'RUC' : 'DNI o documento'}
              <input
                value={billing.document}
                onChange={(e) => void setDocument(e.target.value)}
                inputMode={billing.receipt === 'FACTURA' ? 'numeric' : 'text'}
                maxLength={15}
                placeholder={
                  billing.receipt === 'FACTURA' ? '11 dígitos' : 'Vacío: clientes varios'
                }
                aria-invalid={tried && Boolean(bill.errors.document)}
              />
              {tried && bill.errors.document && (
                <small className="field-error">{bill.errors.document}</small>
              )}
            </label>
            {(billing.receipt === 'FACTURA' || billing.document.trim() !== '') && (
              <label className="field">
                {billing.receipt === 'FACTURA' ? 'Razón social' : 'Nombre'}
                <input
                  value={billing.name}
                  onChange={(e) => setBilling((current) => ({ ...current, name: e.target.value }))}
                  maxLength={255}
                  aria-invalid={tried && Boolean(bill.errors.name)}
                />
                {tried && bill.errors.name && (
                  <small className="field-error">{bill.errors.name}</small>
                )}
              </label>
            )}
          </div>
        )}
        <details className="pos-customer">
          <summary>
            {customer
              ? `Cliente: ${customer.name ?? customer.email}`
              : 'Cliente registrado (opcional)'}
          </summary>
          <CustomerPicker customer={customer} onPick={pickCustomer} />
        </details>

        <div className="pos-row">
          <span className="pos-label">Pago</span>
          <div className="pos-pay" role="radiogroup" aria-label="Medio de pago">
            {paymentMethods.map((item) => (
              <button
                key={item.value}
                type="button"
                role="radio"
                aria-checked={payment.method === item.value}
                onClick={() => setPayment({ ...payment, method: item.value })}
              >
                {payIcons[item.value]}
                <span>{shortLabels[item.value]}</span>
              </button>
            ))}
          </div>
        </div>
        {payment.method === 'CASH' ? (
          <div className="pos-cash">
            <label className="field">
              Recibido
              <input
                value={payment.received}
                onChange={(e) => setPayment({ ...payment, received: e.target.value })}
                inputMode="decimal"
                placeholder={total ? total.toFixed(2) : '0.00'}
              />
            </label>
            <div className="pos-bills">
              {bills
                .filter((value) => value >= total)
                .slice(0, 4)
                .map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setPayment({ ...payment, received: String(value) })}
                  >
                    S/ {value}
                  </button>
                ))}
            </div>
            <p className="pos-change">
              Vuelto <strong>{money(change)}</strong>
            </p>
          </div>
        ) : (
          <label className="field">
            N.º de operación
            <input
              value={payment.reference}
              onChange={(e) => setPayment({ ...payment, reference: e.target.value })}
              maxLength={255}
              aria-invalid={tried && Boolean(payError)}
            />
          </label>
        )}
        {payError && (tried || payment.method === 'CASH') && (
          <small className="field-error">{payError}</small>
        )}

        <div className="pos-row">
          <span className="pos-label">Imprimir</span>
          <div className="pos-segment is-small" role="radiogroup" aria-label="Impresión">
            {printFormats.map((item) => (
              <button
                key={item.value}
                type="button"
                role="radio"
                aria-checked={print === item.value}
                onClick={() => choosePrint(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {error && <ErrorBox message={error} />}
        <button
          type="button"
          className="button button-primary pos-charge"
          disabled={busy || !lines.length || !cashOpen}
          onClick={() => void charge()}
        >
          {busy ? 'Registrando…' : `Cobrar ${money(total)}`}
          <small>F9</small>
        </button>
        <p className="pos-confirm">Al cobrar confirmas: {paymentConfirmations[payment.method]}</p>
      </section>
    </div>
  );
}
