import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { BillingFields } from '../components/checkout/BillingFields';
import { PaymentLogo } from '../components/checkout/PaymentLogo';
import { DeliveryFields } from '../components/checkout/DeliveryFields';
import { ProductImage } from '../components/ProductImage';
import { StoreIcon, TruckIcon } from '../components/icons';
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
  agencyName,
  checkoutAttemptKey,
  deliveryCost,
  deliveryFromProfile,
  deliveryPayload,
  forgetCheckoutAttempt,
  splitDeliveryErrors,
  validateDelivery,
  type DeliveryForm,
} from '../lib/delivery';
import { api } from '../services/api';
import { money, useShop } from '../state';
import type { CartLine, DeliveryMethod, DeliveryOptions, Payment, Profile } from '../types';
import { ErrorBox, useData } from '../ui';
import '../../css/checkout-steps.css';

/** What the customer pays with: the online gateway, or Yape, Plin or a transfer checked by SYSCON. */
type PayChoice = 'GATEWAY' | ManualMethod;

const manualText: Record<ManualMethod, { title: string; text: string; icon: ReactNode }> = {
  YAPE: {
    title: 'Yape',
    text: 'Pagas desde tu app y nos envías el comprobante.',
    icon: <PaymentLogo brand="YAPE" />,
  },
  PLIN: {
    title: 'Plin',
    text: 'Pagas desde tu app y nos envías el comprobante.',
    icon: <PaymentLogo brand="PLIN" />,
  },
  TRANSFER: {
    title: 'Transferencia bancaria',
    text: 'Transfieres desde tu banco y nos envías la constancia.',
    icon: <PaymentLogo brand="TRANSFER" />,
  },
};

const costText = (cost: number | null) =>
  cost === null ? 'No disponible' : cost === 0 ? 'Gratis' : money(cost);

/** What the customer sees as the shipping cost of each method. */
const methodCostText = (method: DeliveryMethod, cost: number | null) =>
  method === 'AGENCY' && cost !== null ? 'Pago en destino' : costText(cost);

type StepNumber = 1 | 2 | 3 | 4;

/**
 * One step of the checkout: the current one shows its form, a finished one a summary that can be
 * reopened, and a later one only its title until the previous steps are done.
 */
function Step({
  number,
  current,
  title,
  summary,
  onEdit,
  children,
}: {
  number: StepNumber;
  current: StepNumber;
  title: string;
  summary?: ReactNode;
  onEdit: () => void;
  children: ReactNode;
}) {
  const state = number === current ? 'active' : number < current ? 'done' : 'todo';
  return (
    <section
      className={`co-card co-step is-${state}`}
      aria-label={`Paso ${number}: ${title}`}
      aria-current={state === 'active' ? 'step' : undefined}
    >
      <div className="co-card-head">
        <h2>
          <span className="co-step-number" aria-hidden="true">
            {state === 'done' ? '✓' : number}
          </span>
          {title}
        </h2>
        {state === 'done' && (
          <button type="button" className="co-link" onClick={onEdit}>
            Modificar
          </button>
        )}
      </div>
      {state === 'active' ? children : state === 'done' && summary}
    </section>
  );
}

export function Checkout() {
  const { cart: cartLines, clear, user } = useShop();
  const location = useLocation();
  // "Comprar ahora" from a product page: only that product, the cart is not touched.
  const [buyNow] = useState<CartLine | null>(
    () => (location.state as { buyNow?: CartLine } | null)?.buyNow ?? null,
  );
  const [buyNowLines] = useState(() => (buyNow ? [buyNow] : undefined));
  const review = useCartReview(buyNowLines);
  const { issues, checking } = review;
  const cart = buyNowLines ? review.lines : cartLines;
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
  // The boleta comes selected; the customer can switch to a factura.
  const [type, setType] = useState<BillingForm['type']>('03');
  const [step, setStep] = useState<StepNumber>(1);
  const [delivery, setDelivery] = useState<DeliveryForm>(() =>
    deliveryFromProfile({ firstName: user?.firstName ?? null, lastName: user?.lastName ?? null }),
  );
  const deliveryOptions = useData<DeliveryOptions>(api.deliveryOptions);
  const options = deliveryOptions.data;
  const edited = useRef(false);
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
  const split = splitDeliveryErrors(deliveryErrors);
  const placeInvalid = Object.keys(split.place).length > 0;
  const contactInvalid = Object.keys(split.contact).length > 0;
  const invalid = billingInvalid || placeInvalid || contactInvalid;
  /** Moves to the next step once this one is complete; otherwise points at what is missing. */
  const advance = () => {
    const missing =
      (step === 1 && (placeInvalid || shipping === null)) ||
      (step === 3 && billingInvalid) ||
      (step === 4 && contactInvalid);
    if (missing) {
      setValidationAttempt((attempt) => attempt + 1);
      return;
    }
    if (step === 2 && !provider) return;
    setValidationAttempt(0);
    setStep((current) => (current < 4 ? ((current + 1) as StepNumber) : current));
  };
  const payTitle =
    pay === null
      ? ''
      : pay === 'GATEWAY'
        ? gateway!.label.replace(/^Pagar con /, '')
        : manualText[pay].title;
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
    if (step < 4) {
      advance();
      return;
    }
    if (invalid) {
      // An earlier step can only be wrong here if its options changed: go back to it.
      if (placeInvalid) setStep(1);
      else if (billingInvalid) setStep(3);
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
      if (!buyNow) clear();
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
  const backTo = buyNow ? `/producto/${buyNow.product.id}` : '/carrito';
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
  // SYSCON does not deliver to homes: pickup in the store or shipping through an agency.
  const methodsList: DeliveryMethod[] = ['PICKUP', 'AGENCY'];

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
              </li>
            );
          })}
        </ul>
        {!buyNow && (
          <Link className="co-link" to="/carrito">
            Editar carrito
          </Link>
        )}

        <Step
          number={1}
          current={step}
          title="Forma de entrega"
          onEdit={() => setStep(1)}
          summary={
            <p className="co-summary-line">
              {delivery.method === 'PICKUP'
                ? `Retiro en tienda · ${options?.pickup.address ?? 'Tienda SYSCON'}`
                : `Envío a provincia · ${agencyName(delivery) || 'Agencia'} · ${[delivery.city, delivery.department].filter((part) => part.trim()).join(', ')}`}
            </p>
          }
        >
          {deliveryOptions.error ? (
            <ErrorBox
              message={`No pudimos cargar las opciones de entrega. ${deliveryOptions.error}`}
              retry={deliveryOptions.reload}
            />
          ) : (
            <>
              <div className="co-toggle" role="radiogroup" aria-label="Forma de entrega">
                {methodsList.map((method) => {
                  const option = method === 'PICKUP' ? options?.pickup : options?.agency;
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
                      {method === 'PICKUP' ? 'Retiro en tienda' : 'Envío a provincia'}
                      <small className={method === 'PICKUP' && cost === 0 ? 'is-free' : undefined}>
                        {options
                          ? option?.enabled
                            ? methodCostText(method, cost)
                            : 'No disponible'
                          : '…'}
                      </small>
                    </button>
                  );
                })}
              </div>
              <div className="co-place">
                {delivery.method === 'PICKUP' ? <StoreIcon size={26} /> : <TruckIcon size={26} />}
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
                      <strong>
                        {agencyName(delivery) || 'Agencia'} · {delivery.address}
                      </strong>
                      <span>
                        {[delivery.city, delivery.department]
                          .filter((part) => part.trim())
                          .join(', ')}
                        {' · Pagas el flete al recoger'}
                      </span>
                    </>
                  ) : (
                    <>
                      <strong>Agrega la agencia y el destino</strong>
                      <span>
                        Enviamos por Shalom, Olva y otras agencias. Pagas el flete al recoger.
                      </span>
                    </>
                  )}
                </div>
              </div>
              {delivery.method === 'AGENCY' && (
                <DeliveryFields
                  form={delivery}
                  options={options}
                  errors={showErrors ? split.place : {}}
                  onChange={updateDelivery}
                  showMethod={false}
                  part="place"
                />
              )}
              <button type="button" className="co-next" onClick={advance}>
                Continuar
              </button>
            </>
          )}
        </Step>

        <Step
          number={2}
          current={step}
          title="Medio de pago"
          onEdit={() => setStep(2)}
          summary={<p className="co-summary-line">{payTitle}</p>}
        >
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
                  <PaymentLogo brand={gateway.provider} />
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
          {provider && (
            <button type="button" className="co-next" onClick={advance}>
              Continuar
            </button>
          )}
        </Step>

        <Step
          number={3}
          current={step}
          title="Datos de facturación"
          onEdit={() => setStep(3)}
          summary={<p className="co-summary-line">{billingSummary(billing)}</p>}
        >
          <p className="co-note">
            Los usamos para emitir tu comprobante electrónico. Quedan guardados para tus próximas
            compras y puedes cambiarlos cuando quieras.
          </p>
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
          <button type="button" className="co-next" onClick={advance}>
            Continuar
          </button>
        </Step>

        <Step
          number={4}
          current={step}
          title={delivery.method === 'AGENCY' ? 'Quién recoge' : 'Quién retira'}
          onEdit={() => setStep(4)}
          summary={
            <p className="co-summary-line">
              {[
                delivery.contactName.trim(),
                `DNI ${delivery.recipientDocument.trim()}`,
                delivery.contactPhone.trim(),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          }
        >
          <DeliveryFields
            form={delivery}
            options={options}
            errors={showErrors ? split.contact : {}}
            onChange={updateDelivery}
            showMethod={false}
            part="contact"
          />
          <p className="co-note">
            Lo guardamos para tus próximas compras; puedes cambiarlo cuando quieras.
          </p>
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
            <dt>{delivery.method === 'PICKUP' ? 'Retiro en tienda' : 'Envío por agencia'}</dt>
            <dd className={delivery.method === 'PICKUP' && shipping === 0 ? 'is-free' : undefined}>
              {shipping === null ? '—' : methodCostText(delivery.method, shipping)}
            </dd>
          </div>
        </dl>
        <div className="co-total">
          <span>Total</span>
          <strong>{money(subtotal + (shipping ?? 0))}</strong>
        </div>
        {showErrors && invalid && step === 4 && (
          <p className="notice error" role="alert">
            Completa los datos marcados para continuar.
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
            {buyNow
              ? 'Este producto ya no está disponible en esa cantidad.'
              : 'Hay productos que requieren atención.'}{' '}
            <Link to={backTo}>{buyNow ? 'Volver al producto' : 'Revisar carrito'}</Link>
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
                    : step < 4
                      ? 'Continuar'
                      : 'Pagar y finalizar'}
        </button>
      </aside>
    </div>
  );
}

type Forms = Record<BillingForm['type'], BillingForm>;
type Identity = { firstName?: string | null; lastName?: string | null } | null;

/**
 * One form per document type, so switching boleta / factura keeps what was typed in each. The data
 * saved from the last purchase of each type wins; otherwise the profile fills what it can.
 */
function initialForms(user: Identity, profile?: Profile): Forms {
  const base = billingFromProfile(
    profile ?? { firstName: user?.firstName ?? null, lastName: user?.lastName ?? null },
  );
  const empty = { documentNumber: '', name: '', address: '' };
  const fallback: Forms =
    base.type === '01'
      ? { '01': base, '03': { ...empty, type: '03', documentType: '1' } }
      : { '03': base, '01': { ...empty, type: '01', documentType: '6' } };
  const saved = (kind: BillingForm['type']): BillingForm => {
    const stored = profile?.billing?.[kind];
    return stored
      ? {
          type: kind,
          documentType: stored.documentType,
          documentNumber: stored.documentNumber,
          name: stored.name,
          address: stored.address ?? '',
        }
      : fallback[kind];
  };
  return { '03': saved('03'), '01': saved('01') };
}
