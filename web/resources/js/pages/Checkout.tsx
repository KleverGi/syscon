import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { BillingFields } from '../components/checkout/BillingFields';
import { DeliveryFields } from '../components/checkout/DeliveryFields';
import { ProductImage } from '../components/ProductImage';
import { BuildingIcon, CardIcon, HomeIcon, PhoneIcon, StoreIcon } from '../components/icons';
import { useCartReview } from '../hooks/useCartReview';
import { manualMethods, onlineGateway, type ManualMethod } from '../lib/sales';
import {
  billingFromProfile,
  billingPayload,
  billingSummary,
  validateBilling,
  type BillingForm,
} from '../lib/billing';
import { cartTotal, cartUnits, issueMessages } from '../lib/cart';
import {
  checkoutAttemptKey,
  deliveryCost,
  deliveryFromProfile,
  deliveryPayload,
  forgetCheckoutAttempt,
  validateDelivery,
  type DeliveryForm,
} from '../lib/delivery';
import { api } from '../services/api';
import { money, useShop } from '../state';
import type { DeliveryMethod, DeliveryOptions, Payment, Profile } from '../types';
import { ErrorBox, useData } from '../ui';
import '../../css/checkout-steps.css';

/** What the customer pays with: the online gateway, or Yape, Plin or a transfer checked by SYSCON. */
type PayChoice = 'GATEWAY' | ManualMethod;

const manualText: Record<ManualMethod, { title: string; text: string; icon: ReactNode }> = {
  YAPE: {
    title: 'Yape',
    text: 'Pagas desde tu app y nos envías el comprobante.',
    icon: <PhoneIcon size={20} />,
  },
  PLIN: {
    title: 'Plin',
    text: 'Pagas desde tu app y nos envías el comprobante.',
    icon: <PhoneIcon size={20} />,
  },
  TRANSFER: {
    title: 'Transferencia bancaria',
    text: 'Transfieres desde tu banco y nos envías la constancia.',
    icon: <BuildingIcon size={20} />,
  },
};

const costText = (cost: number | null) =>
  cost === null ? 'No disponible' : cost === 0 ? 'Gratis' : money(cost);

/** White card of the checkout's left column. */
function Step({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="co-card" aria-label={title}>
      <div className="co-card-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Checkout() {
  const { cart, clear, user } = useShop();
  const { issues, checking } = useCartReview();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const methods = useData(api.paymentMethods);
  const gateway = onlineGateway(methods.data?.gateways);
  const manual = Boolean(methods.data?.manual);
  const [choice, setChoice] = useState<PayChoice>('GATEWAY');
  // The chosen option, or the first one available.
  const pay: PayChoice | null =
    choice === 'GATEWAY' ? (gateway ? 'GATEWAY' : manual ? 'YAPE' : null) : manual ? choice : null;
  const provider = pay === null ? null : pay === 'GATEWAY' ? gateway!.provider : 'MANUAL';
  const [forms, setForms] = useState(() => initialForms(user));
  const [type, setType] = useState<BillingForm['type']>('03');
  const [delivery, setDelivery] = useState<DeliveryForm>(() =>
    deliveryFromProfile({ firstName: user?.firstName ?? null, lastName: user?.lastName ?? null }),
  );
  const deliveryOptions = useData<DeliveryOptions>(api.deliveryOptions);
  const options = deliveryOptions.data;
  const edited = useRef(false);
  const [editDelivery, setEditDelivery] = useState(false);
  const [editBilling, setEditBilling] = useState(false);
  const [validationAttempt, setValidationAttempt] = useState(0);
  const showErrors = validationAttempt > 0;
  const checkoutRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!validationAttempt) return;
    const field = checkoutRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    field?.focus();
  }, [validationAttempt]);

  // Prefill from the stored profile unless the customer already started typing.
  useEffect(() => {
    let active = true;
    api
      .profile()
      .then((profile) => {
        if (!active || edited.current) return;
        setForms(initialForms(user, profile));
        setType(billingFromProfile(profile).type);
        setDelivery(deliveryFromProfile(profile));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
    // The profile is read once per visit; later user changes do not reset the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const billing = forms[type];
  const shipping = deliveryCost(delivery.method, options);
  const subtotal = cartTotal(cart);
  const billingErrors = validateBilling(billing, subtotal + (shipping ?? 0));
  const deliveryErrors = validateDelivery(delivery, options);
  const billingInvalid = Object.keys(billingErrors).length > 0;
  const deliveryInvalid = Object.keys(deliveryErrors).length > 0;
  const invalid = billingInvalid || deliveryInvalid;
  // A section opens by itself when its data is missing or wrong after trying to pay.
  const deliveryOpen =
    editDelivery ||
    (showErrors && deliveryInvalid) ||
    // Home delivery without an address yet: ask for it right away.
    (delivery.method === 'DELIVERY' && !delivery.address.trim());
  const billingOpen = editBilling || (showErrors && billingInvalid);
  const updateBilling = (patch: Partial<BillingForm>) => {
    edited.current = true;
    setForms((current) => ({ ...current, [type]: { ...current[type], ...patch } }));
  };
  const updateDelivery = (patch: Partial<DeliveryForm>) => {
    edited.current = true;
    setDelivery((current) => ({ ...current, ...patch }));
  };

  const submit = async () => {
    if (busy || blocked || !provider) return;
    if (invalid) {
      setValidationAttempt((attempt) => attempt + 1);
      return;
    }
    setBusy(true);
    setError('');
    const payload = {
      items: cart.map((line) => ({ productId: line.product.id, quantity: line.quantity })),
      billing: billingPayload(billing),
      delivery: deliveryPayload(delivery),
    };
    try {
      // A retry of this same purchase reuses the key, so it cannot create a second order.
      const order = await api.createOrder({
        ...payload,
        idempotencyKey: checkoutAttemptKey(payload),
      });
      forgetCheckoutAttempt();
      clear();
      // If opening the payment fails, the purchase page offers to pay again.
      let payment: Payment | null = null;
      try {
        payment = await api.createPayment(order.id, provider);
      } catch {
        payment = null;
      }
      if (provider !== 'MANUAL' && payment?.paymentUrl) {
        window.location.assign(payment.paymentUrl);
        return;
      }
      navigate(`/pedido/${order.id}?nuevo=1`, {
        state: { payment, method: pay !== 'GATEWAY' ? pay : undefined },
      });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  if (!cart.length && !busy) return <Navigate to="/carrito" replace />;
  const blocked =
    checking ||
    issues.size > 0 ||
    shipping === null ||
    !options ||
    deliveryOptions.loading ||
    Boolean(deliveryOptions.error) ||
    methods.loading ||
    !provider;
  const units = cartUnits(cart);
  const payLabel =
    pay === null
      ? ''
      : pay === 'GATEWAY'
        ? (gateway?.label.replace(/^Pagar con /, '') ?? '')
        : manualText[pay].title;
  const methodsList: DeliveryMethod[] = ['PICKUP', 'DELIVERY'];

  return (
    <div className="container co-page" ref={checkoutRef}>
      <div className="co-main">
        <h1 className="co-title">Finaliza tu compra</h1>
        <ul className="co-products" aria-label="Productos de tu compra">
          {cart.map(({ product, quantity }) => {
            const issue = issues.get(product.id);
            return (
              <li key={product.id}>
                <span className="co-product-image">
                  <ProductImage product={product} badge={false} />
                </span>
                <span className="co-product-name">
                  {product.name}
                  <small>
                    {quantity} {quantity === 1 ? 'unidad' : 'unidades'} ·{' '}
                    {money(Number(product.price))} c/u
                  </small>
                  {issue && <small className="cart-line-issue">{issueMessages[issue]}</small>}
                </span>
                <strong>{money(Number(product.price) * quantity)}</strong>
              </li>
            );
          })}
        </ul>
        <Link className="co-link" to="/carrito">
          Editar carrito
        </Link>

        <Step title="Forma de entrega">
          {deliveryOptions.error ? (
            <ErrorBox
              message={`No pudimos cargar las opciones de entrega. ${deliveryOptions.error}`}
              retry={deliveryOptions.reload}
            />
          ) : (
            <>
              <div className="co-toggle" role="radiogroup" aria-label="Forma de entrega">
                {methodsList.map((method) => {
                  const option = method === 'PICKUP' ? options?.pickup : options?.delivery;
                  const cost = deliveryCost(method, options);
                  return (
                    <button
                      key={method}
                      type="button"
                      role="radio"
                      aria-checked={delivery.method === method}
                      disabled={!option?.enabled}
                      onClick={() => updateDelivery({ method })}
                    >
                      {method === 'PICKUP' ? 'Retiro en tienda' : 'Envío a domicilio'}
                      <small className={cost === 0 ? 'is-free' : undefined}>
                        {options ? (option?.enabled ? costText(cost) : 'No disponible') : '…'}
                      </small>
                    </button>
                  );
                })}
              </div>
              <div className="co-place">
                {delivery.method === 'PICKUP' ? <StoreIcon size={26} /> : <HomeIcon size={26} />}
                <div>
                  {delivery.method === 'PICKUP' ? (
                    <>
                      <strong>{options?.pickup.address ?? 'Tienda SYSCON'}</strong>
                      <span>
                        {options?.pickup.hours ?? 'Te indicaremos el horario al confirmar el pago.'}
                      </span>
                    </>
                  ) : delivery.address.trim() ? (
                    <>
                      <strong>{delivery.address}</strong>
                      <span>
                        {[delivery.district, delivery.reference]
                          .filter((part) => part.trim())
                          .join(' · ')}
                      </span>
                    </>
                  ) : (
                    <>
                      <strong>Agrega la dirección de entrega</strong>
                      <span>
                        {options?.delivery.areas ? `Cobertura: ${options.delivery.areas}` : ''}
                      </span>
                    </>
                  )}
                  <span className="co-contact">
                    {delivery.method === 'PICKUP' ? 'Retira' : 'Recibe'}:{' '}
                    {[
                      delivery.contactName.trim() || 'Falta el nombre',
                      delivery.contactPhone.trim() || 'falta el celular',
                    ].join(' · ')}
                  </span>
                  <button
                    type="button"
                    className="co-link"
                    aria-expanded={deliveryOpen}
                    onClick={() => setEditDelivery(!deliveryOpen)}
                  >
                    {deliveryOpen
                      ? 'Listo'
                      : delivery.method === 'DELIVERY'
                        ? 'Cambiar dirección o contacto'
                        : 'Cambiar contacto'}
                  </button>
                </div>
              </div>
              {deliveryOpen && (
                <DeliveryFields
                  form={delivery}
                  options={options}
                  errors={showErrors ? deliveryErrors : {}}
                  onChange={updateDelivery}
                  showMethod={false}
                />
              )}
            </>
          )}
        </Step>

        <Step title="Medios de pago">
          <div className="co-pay" role="radiogroup" aria-label="Medio de pago">
            {gateway && (
              <label className={`co-pay-option${pay === 'GATEWAY' ? ' is-active' : ''}`}>
                <input
                  type="radio"
                  name="pay"
                  checked={pay === 'GATEWAY'}
                  onChange={() => setChoice('GATEWAY')}
                />
                <span className="co-pay-icon">
                  <CardIcon size={20} />
                </span>
                <span>
                  <em className="co-badge">SE CONFIRMA AL INSTANTE</em>
                  <strong>{gateway.label.replace(/^Pagar con /, '')}</strong>
                  <small>
                    Tarjeta de crédito o débito y otros medios, en la página segura de pago.
                  </small>
                </span>
              </label>
            )}
            {manual &&
              manualMethods.map(({ value }) => (
                <label key={value} className={`co-pay-option${pay === value ? ' is-active' : ''}`}>
                  <input
                    type="radio"
                    name="pay"
                    checked={pay === value}
                    onChange={() => setChoice(value)}
                  />
                  <span className="co-pay-icon">{manualText[value].icon}</span>
                  <span>
                    <strong>{manualText[value].title}</strong>
                    <small>{manualText[value].text}</small>
                  </span>
                </label>
              ))}
          </div>
          {pay !== null && pay !== 'GATEWAY' && (
            <p className="co-note">
              Al finalizar te mostramos los datos para pagar. Envías tu número de operación y la
              captura; apartamos tus productos y tu pedido se confirma cuando verificamos el pago.
            </p>
          )}
          {provider ? null : methods.loading ? (
            <p className="co-note">Consultando los medios de pago…</p>
          ) : (
            <p className="notice error" role="alert">
              No hay medios de pago disponibles en este momento. Intenta en unos minutos o{' '}
              <Link to="/contacto">consulta con SYSCON</Link>.{' '}
              <button type="button" className="link-button" onClick={methods.reload}>
                Reintentar
              </button>
            </p>
          )}
        </Step>

        <Step title="Facturación">
          {billingInvalid && !billingOpen ? (
            <p className="co-missing">
              <span aria-hidden="true">!</span> Agrega estos datos para continuar
            </p>
          ) : (
            !billingOpen && <p className="co-summary-line">{billingSummary(billing)}</p>
          )}
          {!billingOpen && (
            <p className="co-note">
              Los datos son necesarios para emitir tu comprobante electrónico.
            </p>
          )}
          {billingOpen && (
            <BillingFields
              type={type}
              form={billing}
              errors={showErrors ? billingErrors : {}}
              onType={(value) => {
                edited.current = true;
                setType(value);
              }}
              onChange={updateBilling}
            />
          )}
          <button
            type="button"
            className="co-link"
            aria-expanded={billingOpen}
            onClick={() => setEditBilling(!billingOpen)}
          >
            {billingOpen ? 'Listo' : billingInvalid ? 'Agregar datos' : 'Modificar'}
          </button>
        </Step>
        {error && <ErrorBox message={error} />}
      </div>

      <aside className="co-summary" aria-label="Resumen de compra">
        <h2>Resumen de compra</h2>
        <dl>
          <div>
            <dt>{units === 1 ? 'Producto' : `Productos (${units})`}</dt>
            <dd>{money(subtotal)}</dd>
          </div>
          <div>
            <dt>{delivery.method === 'PICKUP' ? 'Retiro en tienda' : 'Envío'}</dt>
            <dd className={shipping === 0 ? 'is-free' : undefined}>
              {shipping === null ? '—' : costText(shipping)}
            </dd>
          </div>
        </dl>
        <div className="co-total">
          <span>Total</span>
          <strong>{money(subtotal + (shipping ?? 0))}</strong>
        </div>
        <p className="co-total-note">Incluye IGV.{payLabel && ` Pagas con ${payLabel}.`}</p>
        {user?.email && (
          <p className="co-total-note">
            Enviaremos la confirmación a <strong>{user.email}</strong>.
          </p>
        )}
        {showErrors && invalid && (
          <p className="notice error" role="alert">
            Completa los datos de entrega y facturación para continuar.
          </p>
        )}
        {options && !deliveryOptions.loading && !deliveryOptions.error && shipping === null && (
          <p className="notice" role="status">
            No hay tarifa para esta entrega. Elige otra forma o{' '}
            <Link to="/contacto">consulta con SYSCON</Link>.
          </p>
        )}
        {issues.size > 0 && (
          <p className="notice error" role="alert">
            Hay productos que requieren atención. <Link to="/carrito">Revisar carrito</Link>
          </p>
        )}
        <button type="button" className="co-submit" disabled={busy || blocked} onClick={submit}>
          {busy
            ? 'Procesando…'
            : deliveryOptions.error
              ? 'Entrega no disponible'
              : checking || deliveryOptions.loading || !options || methods.loading
                ? 'Verificando disponibilidad…'
                : shipping === null
                  ? 'Elige una forma de entrega'
                  : !provider
                    ? 'Pago no disponible'
                    : 'Pagar y finalizar'}
        </button>
        <p className="co-total-note">
          Tu compra se convierte en pedido cuando se confirma el pago.
        </p>
      </aside>
    </div>
  );
}

type Forms = Record<BillingForm['type'], BillingForm>;
type Identity = { firstName?: string | null; lastName?: string | null } | null;

/** One form per document type, so switching boleta / factura keeps what was typed in each. */
function initialForms(user: Identity, profile?: Profile): Forms {
  const base = billingFromProfile(
    profile ?? { firstName: user?.firstName ?? null, lastName: user?.lastName ?? null },
  );
  const empty = { documentNumber: '', name: '', address: '' };
  return base.type === '01'
    ? { '01': base, '03': { ...empty, type: '03', documentType: '1' } }
    : { '03': base, '01': { ...empty, type: '01', documentType: '6' } };
}
