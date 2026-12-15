import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CustomerPicker } from '../../components/backoffice/CustomerPicker';
import { PageHeader } from '../../components/backoffice/PageHeader';
import { SaleResult } from '../../components/backoffice/SaleResult';
import { BillingFields } from '../../components/checkout/BillingFields';
import { PaymentLogo } from '../../components/checkout/PaymentLogo';
import { CardIcon, CashIcon, CheckIcon } from '../../components/icons';
import { ProductImage } from '../../components/ProductImage';
import { QuantityStepper } from '../../components/shared/QuantityStepper';
import {
  billingPayload,
  billingSummary,
  invoiceTypeLabel,
  validateBilling,
  type BillingForm,
} from '../../lib/billing';
import { addToCart, cartTotal, setCartQuantity } from '../../lib/cart';
import { matchesQuery, productSpecifications } from '../../lib/catalog';
import {
  billingForCustomer,
  cashChange,
  paymentError,
  paymentMethods,
  type SalePayment,
  paymentConfirmations,
} from '../../lib/sales';
import { api } from '../../services/api';
import { money } from '../../state';
import type { CartLine, CustomerMatch, Invoice, Product, StoreSale } from '../../types';
import { useData, ErrorBox, Loading } from '../../ui';
import '../../../css/checkout-steps.css';

type Step = 1 | 2 | 3;
const steps: { number: Step; title: string }[] = [
  { number: 1, title: 'Productos' },
  { number: 2, title: 'Cliente y comprobante' },
  { number: 3, title: 'Pago' },
];

/** How each payment is taken in the store, with its logo. */
const payIcons: Record<SalePayment['method'], ReactNode> = {
  CASH: <CashIcon size={22} />,
  CARD: <CardIcon size={22} />,
  YAPE: <PaymentLogo brand="YAPE" size={34} />,
  PLIN: <PaymentLogo brand="PLIN" size={34} />,
  TRANSFER: <PaymentLogo brand="TRANSFER" size={34} />,
};
const payHints: Record<SalePayment['method'], string> = {
  CASH: 'Calcula el vuelto',
  CARD: 'POS: anota la operación',
  YAPE: 'Anota la operación',
  PLIN: 'Anota la operación',
  TRANSFER: 'Anota la operación',
};

const emptyBilling: BillingForm = {
  type: '03',
  documentType: '1',
  documentNumber: '',
  name: '',
  address: '',
};

/**
 * The product picked in the list, as the store shows it: image, what it is, price and stock, with
 * the quantity to add. Once added it offers another product or going on to the next step.
 */
function ProductDetail({
  product,
  inSale,
  onAdd,
  onAnother,
  onContinue,
}: {
  product: Product;
  inSale: number;
  onAdd: (quantity: number) => void;
  onAnother: () => void;
  onContinue: () => void;
}) {
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(0);
  const left = Math.max(0, product.stock - inSale);
  const specs = productSpecifications(product.specifications);
  return (
    <article className="ds-detail" aria-label={`Detalle de ${product.name}`}>
      <div className="ds-detail-media">
        <ProductImage product={product} badge={false} />
      </div>
      <div className="ds-detail-info">
        <p className="ds-detail-meta">
          {[product.category, product.brand].filter(Boolean).join(' · ')}
        </p>
        <h3>{product.name}</h3>
        <p className="ds-detail-sku">Código {product.sku}</p>
        <p className="ds-detail-price">
          {money(Number(product.price))} <small>con IGV</small>
        </p>
        <p className={`ds-detail-stock${left < 1 ? ' is-out' : ''}`}>
          {left < 1
            ? inSale
              ? 'Todo el stock ya está en la venta'
              : 'Sin stock'
            : `${left} disponibles${inSale ? ` · ${inSale} en la venta` : ''}`}
        </p>
        {added > 0 ? (
          <div className="ds-detail-added" role="status">
            <p>
              <CheckIcon size={16} /> Agregaste {added} {added === 1 ? 'unidad' : 'unidades'} a la
              venta.
            </p>
            <div>
              <button type="button" className="button button-secondary" onClick={onAnother}>
                Agregar otro producto
              </button>
              <button type="button" className="button button-primary" onClick={onContinue}>
                Continuar
              </button>
            </div>
          </div>
        ) : (
          left > 0 && (
            <div className="ds-detail-add">
              <QuantityStepper
                label={`Cantidad de ${product.name}`}
                value={Math.min(quantity, left)}
                max={left}
                onChange={setQuantity}
              />
              <button
                type="button"
                className="button button-primary"
                onClick={() => {
                  const units = Math.min(quantity, left);
                  onAdd(units);
                  setAdded(units);
                }}
              >
                Agregar a la venta
              </button>
            </div>
          )
        )}
        {product.description?.trim() && (
          <p className="ds-detail-description">{product.description.trim()}</p>
        )}
        {specs.length > 0 && (
          <ul className="ds-detail-specs">
            {specs.slice(0, 3).map((line, index) => (
              <li key={index}>{line.text}</li>
            ))}
          </ul>
        )}
      </div>
    </article>
  );
}

/** The sale so far, always beside the steps: products, quantities and total. */
function SaleSummary({
  lines,
  editable,
  onQuantity,
  onRemove,
}: {
  lines: CartLine[];
  editable: boolean;
  onQuantity: (id: string, quantity: number) => void;
  onRemove: (id: string) => void;
}) {
  const total = cartTotal(lines);
  return (
    <aside className="bo-card ds-summary" aria-labelledby="ds-summary-title">
      <h2 id="ds-summary-title">Venta</h2>
      {lines.length ? (
        <ul className="ds-summary-lines">
          {lines.map((line) => (
            <li key={line.product.id}>
              <span className="ds-summary-name">
                <strong>{line.product.name}</strong>
                <small>{money(Number(line.product.price))} c/u</small>
              </span>
              {editable ? (
                <QuantityStepper
                  label={`Cantidad de ${line.product.name}`}
                  value={line.quantity}
                  max={Math.max(1, line.product.stock)}
                  onChange={(value) => onQuantity(line.product.id, value)}
                />
              ) : (
                <span className="ds-summary-qty">× {line.quantity}</span>
              )}
              <span className="ds-summary-amount">
                {money(Number(line.product.price) * line.quantity)}
                {editable && (
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => onRemove(line.product.id)}
                  >
                    Quitar<span className="visually-hidden"> {line.product.name}</span>
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Aún no hay productos en la venta.</p>
      )}
      <p className="ds-summary-total">
        <span>Total (IGV incluido)</span>
        <strong>{money(total)}</strong>
      </p>
    </aside>
  );
}

export function DirectSale() {
  const catalog = useData(api.products);
  const cash = useData(api.cashCurrent);
  const [step, setStep] = useState<Step>(1);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [customer, setCustomer] = useState<CustomerMatch | null>(null);
  const [billing, setBilling] = useState<BillingForm>(emptyBilling);
  const [billingErrors, setBillingErrors] = useState<ReturnType<typeof validateBilling>>({});
  // With a receipt (boleta or factura) or without one, as the customer prefers.
  const [receipt, setReceipt] = useState(true);
  const [payment, setPayment] = useState<SalePayment>({
    method: 'CASH',
    reference: '',
    received: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // One key per sale attempt: a retry after a network error does not charge twice.
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());
  const [result, setResult] = useState<{
    sale: StoreSale;
    invoice: Invoice | null;
    invoiceError: string;
    noReceipt: boolean;
    change: number;
  } | null>(null);

  const total = cartTotal(lines);
  const cashOpen = cash.data?.status === 'OPEN';
  const cashUnavailable = cash.loading || Boolean(cash.error) || !cashOpen;
  // Every published product, narrowed by the search.
  const matches = (catalog.data ?? [])
    .filter((p) => p.active && matchesQuery(p, query))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const selected = matches.find((p) => p.id === selectedId) ?? null;
  const inSale = (id: string) => lines.find((line) => line.product.id === id)?.quantity ?? 0;
  const payError = lines.length ? paymentError(payment, total) : null;

  const pickCustomer = (picked: CustomerMatch | null) => {
    setCustomer(picked);
    setBilling(picked ? billingForCustomer(picked) : emptyBilling);
    setBillingErrors({});
  };
  const go = (next: Step) => {
    setError('');
    if (next >= 2 && !lines.length) return setError('Agrega al menos un producto.');
    if (next === 3 && receipt) {
      const found = validateBilling(billing, total);
      setBillingErrors(found);
      if (Object.keys(found).length) return;
    }
    setStep(next);
  };

  const reset = () => {
    setLines([]);
    setQuery('');
    setSelectedId(null);
    pickCustomer(null);
    setReceipt(true);
    setPayment({ method: 'CASH', reference: '', received: '' });
    setResult(null);
    setError('');
    setStep(1);
    setAttempt(crypto.randomUUID());
    catalog.reload();
  };

  /**
   * Charges the sale. Only the "Cobrar" button of the payment step calls it: pressing Enter in a
   * field, or the "Continuar" that turns into "Cobrar", never charges by itself.
   */
  const charge = async () => {
    if (step !== 3 || busy) return;
    setError('');
    if (!cash.data || cash.loading || cash.error)
      return setError('Abre una caja antes de cobrar esta venta.');
    if (!lines.length) return setError('Agrega al menos un producto.');
    if (payError) return;
    if (!payment.confirmed) return setError('Confirma que el pago llegó antes de cobrar.');
    setBusy(true);
    try {
      const billingData = receipt ? billingPayload(billing) : null;
      const sale = await api.createSale({
        items: lines.map((line) => ({ productId: line.product.id, quantity: line.quantity })),
        customerId: customer?.id ?? null,
        billing: billingData,
        payment: {
          method: payment.method,
          reference: payment.method === 'CASH' ? null : payment.reference.trim(),
          confirmed: Boolean(payment.confirmed),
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
      setResult({
        sale,
        invoice,
        invoiceError,
        noReceipt: !billingData,
        change: payment.method === 'CASH' ? cashChange(payment.received, Number(sale.total)) : 0,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (result) return <SaleResult {...result} onNew={reset} />;

  return (
    <div className="ds-page">
      <PageHeader
        title="Venta directa"
        description="Venta en tienda en tres pasos. El precio, el stock y el IGV los valida el sistema."
      />
      {cash.error ? (
        <ErrorBox message="No pudimos comprobar el estado de la caja." retry={cash.reload} />
      ) : !cash.loading && !cashOpen ? (
        <p className="notice error" role="alert">
          No tienes una caja abierta: ábrela en <Link to="/admin/caja">Caja</Link> antes de cobrar.
        </p>
      ) : null}

      <ol className="ds-steps" aria-label="Pasos de la venta">
        {steps.map(({ number, title }) => (
          <li
            key={number}
            className={number === step ? 'is-active' : number < step ? 'is-done' : undefined}
            aria-current={number === step ? 'step' : undefined}
          >
            <button
              type="button"
              disabled={number > step}
              onClick={() => number < step && setStep(number)}
            >
              <span>{number < step ? '✓' : number}</span>
              {title}
            </button>
          </li>
        ))}
      </ol>

      <div className="ds-layout">
        <form
          className="bo-card ds-stage"
          onSubmit={(event: FormEvent) => event.preventDefault()}
          noValidate
        >
          <div className="ds-stage-body">
            {step === 1 &&
              (catalog.loading && !catalog.data ? (
                <Loading />
              ) : catalog.error ? (
                <ErrorBox message={catalog.error} retry={catalog.reload} />
              ) : (
                <div className="ds-browser-grid">
                  <div className="ds-list">
                    <label className="field">
                      Buscar producto
                      <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Nombre, código, marca o categoría"
                      />
                    </label>
                    {matches.length ? (
                      <ul className="ds-products" aria-label="Productos publicados">
                        {matches.map((product) => (
                          <li key={product.id}>
                            <button
                              type="button"
                              className={product.id === selectedId ? 'is-selected' : undefined}
                              aria-pressed={product.id === selectedId}
                              onClick={() => setSelectedId(product.id)}
                            >
                              <span className="ds-thumb">
                                <ProductImage product={product} badge={false} />
                              </span>
                              <span className="ds-product-text">
                                <strong>{product.name}</strong>
                                <small>
                                  {money(Number(product.price))} ·{' '}
                                  {product.stock < 1 ? 'sin stock' : `${product.stock} disp.`}
                                  {inSale(product.id) > 0 && ` · ${inSale(product.id)} en la venta`}
                                </small>
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="muted">No hay productos publicados con esa búsqueda.</p>
                    )}
                  </div>
                  {selected ? (
                    <ProductDetail
                      key={selected.id}
                      product={selected}
                      inSale={inSale(selected.id)}
                      onAdd={(quantity) =>
                        setLines((current) => addToCart(current, selected, quantity))
                      }
                      onAnother={() => setSelectedId(null)}
                      onContinue={() => go(2)}
                    />
                  ) : (
                    <div className="ds-placeholder">
                      <p>
                        <strong>Elige un producto de la lista</strong>
                        Verás su imagen, precio, stock y características para agregarlo a la venta.
                      </p>
                    </div>
                  )}
                </div>
              ))}

            {step === 2 && (
              <div className="ds-customer">
                <CustomerPicker customer={customer} onPick={pickCustomer} />
                <div className="ds-receipt" role="radiogroup" aria-label="Comprobante">
                  {(
                    [
                      ['03', 'Boleta', 'DNI, carné o pasaporte'],
                      ['01', 'Factura', 'Empresa · RUC'],
                      ['NONE', 'Sin comprobante', 'El cliente no lo quiere'],
                    ] as const
                  ).map(([value, title, text]) => {
                    const checked = value === 'NONE' ? !receipt : receipt && billing.type === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        onClick={() => {
                          setBillingErrors({});
                          if (value === 'NONE') return setReceipt(false);
                          setReceipt(true);
                          setBilling((current) => ({
                            ...current,
                            type: value,
                            documentType:
                              value === '01'
                                ? '6'
                                : current.documentType === '6'
                                  ? '1'
                                  : current.documentType,
                          }));
                        }}
                      >
                        {title}
                        <small>{text}</small>
                      </button>
                    );
                  })}
                </div>
                {receipt ? (
                  <BillingFields
                    context="staff"
                    showType={false}
                    type={billing.type}
                    form={billing}
                    errors={billingErrors}
                    onType={(type) =>
                      setBilling((current) => ({
                        ...current,
                        type,
                        documentType:
                          type === '01'
                            ? '6'
                            : current.documentType === '6'
                              ? '1'
                              : current.documentType,
                      }))
                    }
                    onChange={(patch) => setBilling((current) => ({ ...current, ...patch }))}
                  />
                ) : (
                  <p className="muted">
                    No se emite boleta ni factura. Si el cliente lo pide después, se emite desde
                    Comprobantes.
                  </p>
                )}
              </div>
            )}

            {step === 3 && (
              <div className="ds-payment">
                <p className="ds-recap">
                  <span>Comprobante</span>
                  {receipt ? billingSummary(billing) : 'Sin comprobante'}
                </p>
                <div className="ds-pay" role="radiogroup" aria-label="Medio de pago">
                  {paymentMethods.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      role="radio"
                      aria-checked={payment.method === item.value}
                      onClick={() =>
                        setPayment({ ...payment, method: item.value, confirmed: false })
                      }
                    >
                      <span className="ds-pay-icon">{payIcons[item.value]}</span>
                      <span>
                        <strong>{item.label}</strong>
                        <small>{payHints[item.value]}</small>
                      </span>
                    </button>
                  ))}
                </div>
                {payment.method === 'CASH' ? (
                  <label className="field">
                    Monto recibido (opcional)
                    <input
                      value={payment.received}
                      onChange={(e) => setPayment({ ...payment, received: e.target.value })}
                      inputMode="decimal"
                      placeholder={total.toFixed(2)}
                    />
                    {payment.received && !payError && (
                      <small>Vuelto: {money(cashChange(payment.received, total))}</small>
                    )}
                  </label>
                ) : (
                  <label className="field">
                    N.º de operación
                    <input
                      value={payment.reference}
                      onChange={(e) => setPayment({ ...payment, reference: e.target.value })}
                      maxLength={255}
                    />
                  </label>
                )}
                {payError && <small className="field-error">{payError}</small>}
                <label className={`ds-confirm${payment.confirmed ? ' is-checked' : ''}`}>
                  <input
                    type="checkbox"
                    checked={Boolean(payment.confirmed)}
                    onChange={(e) => setPayment({ ...payment, confirmed: e.target.checked })}
                  />
                  <span>
                    <strong>Confirmo el pago</strong>
                    {paymentConfirmations[payment.method]}
                  </span>
                </label>
              </div>
            )}
          </div>
          {error && <ErrorBox message={error} />}
          <div className="ds-nav">
            {step > 1 && (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setStep((step - 1) as Step)}
              >
                Atrás
              </button>
            )}
            {step < 3 ? (
              <button
                key="next"
                type="button"
                className="button button-primary"
                disabled={!lines.length}
                onClick={(event) => {
                  event.preventDefault();
                  go((step + 1) as Step);
                }}
              >
                Continuar
              </button>
            ) : (
              <button
                key="charge"
                type="button"
                className="button button-primary"
                disabled={busy || !lines.length || cashUnavailable || !payment.confirmed}
                onClick={() => void charge()}
              >
                {busy
                  ? 'Registrando…'
                  : receipt
                    ? `Cobrar ${money(total)} y emitir ${invoiceTypeLabel(billing.type).toLowerCase()}`
                    : `Cobrar ${money(total)} sin comprobante`}
              </button>
            )}
          </div>
        </form>

        <SaleSummary
          lines={lines}
          editable={step === 1}
          onQuantity={(id, quantity) =>
            setLines((current) => setCartQuantity(current, id, quantity))
          }
          onRemove={(id) => setLines((current) => setCartQuantity(current, id, 0))}
        />
      </div>
    </div>
  );
}
