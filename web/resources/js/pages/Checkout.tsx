import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { BillingFields } from '../components/checkout/BillingFields';
import { PaymentLogo } from '../components/checkout/PaymentLogo';
import { CardScreen, cardLabel, type CardData } from '../components/checkout/CardScreen';
import { DeliveryFields } from '../components/checkout/DeliveryFields';
import { ProductImage } from '../components/ProductImage';
import { CardIcon, StoreIcon, TruckIcon } from '../components/icons';
import { YapeRejected, YapeScreen } from '../components/orders/YapePay';
import { emptyYape, yapeAllows, yapeToken, YapeTokenError, type YapeForm } from '../lib/yape';
import { useCartReview } from '../hooks/useCartReview';
import {
  lastPayMethod,
  manualMethods,
  onlineGateway,
  rememberPayMethod,
  type ManualMethod,
} from '../lib/sales';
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
  emptyCartWhenPaid,
  forgetCheckoutAttempt,
  splitDeliveryErrors,
  validateDelivery,
  type DeliveryForm,
} from '../lib/delivery';
import { api, ApiError } from '../services/api';
import { money, useShop } from '../state';
import type { CartLine, DeliveryMethod, DeliveryOptions, Payment, Profile } from '../types';
import { ErrorBox, useData } from '../ui';
import '../../css/checkout-steps.css';

/**
 * What the customer pays with: Mercado Pago's page (cards), Yape through Mercado Pago (phone and
 * approval code, confirmed at once) or, if still enabled, Yape checked by SYSCON with a screenshot.
 */
type PayChoice = 'GATEWAY' | 'YAPE_MP' | 'CARD_MP' | ManualMethod;

const manualText: Record<ManualMethod, { title: string; text: string; icon: ReactNode }> = {
  YAPE: {
    title: 'Yape',
    text: 'Pagas desde tu app y nos envías el comprobante.',
    icon: <PaymentLogo brand="YAPE" />,
  },
};

const costText = (cost: number | null) =>
  cost === null ? 'No disponible' : cost === 0 ? 'Gratis' : money(cost);

/** What the customer sees as the shipping cost of each method. */
const methodCostText = (method: DeliveryMethod, cost: number | null) =>
  method === 'AGENCY' && cost !== null ? 'Pago en destino' : costText(cost);

/**
 * One section of the checkout, all of them required and open in page order: a plain title and, on
 * the right, an optional action such as "Modificar".
 */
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
    <section className="co-card co-step" aria-label={title}>
      <div className="co-card-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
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
  // Yape through Mercado Pago needs the public key to make the token in the browser.
  const yapeKey = methods.data?.gateways.includes('YAPE')
    ? (methods.data.mercadoPagoPublicKey ?? null)
    : null;
  // Above S/ 2000 Yape is shown greyed out and cannot be chosen (the platform refuses it too).
  const yapeOverLimit = !yapeAllows(cartTotal(cart));
  // Nothing marked at first, except the method of the account's last purchase. Yape is listed
  // first, then the card.
  const [choice, setChoice] = useState<PayChoice | null>(
    () => lastPayMethod(user?.id) as PayChoice | null,
  );
  // The card is filled in here (Mercado Pago's secure fields) when Checkout API is enabled;
  // otherwise "Tarjeta" goes to Mercado Pago's own page.
  const cardKey = methods.data?.gateways.includes('CARD')
    ? (methods.data.mercadoPagoPublicKey ?? null)
    : null;
  const cardChoice: PayChoice | null = cardKey ? 'CARD_MP' : gateway ? 'GATEWAY' : null;
  const available: PayChoice[] = [
    ...(yapeKey && !yapeOverLimit ? (['YAPE_MP'] as const) : []),
    ...(cardChoice ? [cardChoice] : []),
    ...(manual ? manualMethods.map(({ value }) => value) : []),
  ];
  // A card remembered either way is the card option available now.
  const wanted = choice === 'GATEWAY' || choice === 'CARD_MP' ? cardChoice : choice;
  // The chosen option while it is available; otherwise none (the customer picks one).
  const pay: PayChoice | null = wanted && available.includes(wanted) ? wanted : null;
  const noPayMethods = !methods.loading && available.length === 0;
  const provider =
    pay === null
      ? null
      : pay === 'GATEWAY'
        ? gateway!.provider
        : pay === 'YAPE_MP'
          ? 'YAPE'
          : pay === 'CARD_MP'
            ? 'CARD'
            : 'MANUAL';
  // The card filled in its own screen, kept until "Pagar y finalizar" (a token, not the number).
  const [card, setCard] = useState<CardData | null>(null);
  const [cardScreen, setCardScreen] = useState({ open: false, error: '' });
  const openCard = (error = '') => {
    setCardScreen({ open: true, error });
    window.scrollTo({ top: 0 });
  };
  // Yape: its own screen asks for the phone and approval code; "Continuar" keeps them here and
  // brings the customer back to the purchase, where "Pagar y finalizar" charges them.
  const [yape, setYape] = useState<YapeForm | null>(null);
  const [yapeScreen, setYapeScreen] = useState<{
    open: boolean;
    error: string;
    blocked: boolean;
    phone: string;
  }>({ open: false, error: '', blocked: false, phone: '' });
  /** @param blocked Too many rejections: the screen explains it and only offers another way. */
  const openYape = (error = '', blocked = false) => {
    setYapeScreen({ open: true, error, blocked, phone: yape?.phone ?? yapeScreen.phone });
    window.scrollTo({ top: 0 });
  };
  // Billing and who picks up fold into one line once complete; "Modificar" opens them again.
  const [editBilling, setEditBilling] = useState(false);
  const [editContact, setEditContact] = useState(false);
  const [forms, setForms] = useState(() => initialForms(user));
  // The boleta comes selected; the customer can switch to a factura.
  const [type, setType] = useState<BillingForm['type']>('03');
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
  // Typing keeps the section open until "Listo", so it never folds in the middle of a word.
  const billingOpen = editBilling || billingInvalid;
  const contactOpen = editContact || contactInvalid;
  const updateBilling = (patch: Partial<BillingForm>) => {
    setEditBilling(true);
    edited.current = true;
    setForms((current) => ({ ...current, [type]: { ...current[type], ...patch } }));
  };
  const updateDelivery = (patch: Partial<DeliveryForm>) => {
    edited.current = true;
    setDelivery((current) => ({ ...current, ...patch }));
  };

  /** @param yapeNow Yape data typed on the rejection screen, paid right away with "Pagar". */
  const submit = async (yapeNow?: YapeForm) => {
    if (busy || blocked) return;
    const yapeData = yapeNow ?? yape;
    if (invalid || !provider) {
      // Every section is required: mark what is missing and go to the first one, in page order.
      setValidationAttempt((attempt) => attempt + 1);
      return;
    }
    if (pay === 'CARD_MP' && !card) {
      openCard();
      return;
    }
    if (pay === 'YAPE_MP' && !yapeData) {
      openYape();
      return;
    }
    setBusy(true);
    setError('');
    // The approval code becomes a single-use token before buying: an expired code is fixed on the
    // Yape screen without creating a purchase.
    let token = '';
    if (pay === 'YAPE_MP' && yapeData) {
      try {
        token = await yapeToken(yapeKey!, yapeData);
      } catch (e) {
        if (e instanceof YapeTokenError) void api.reportYapeTokenError(e.detail);
        setYape(null);
        setBusy(false);
        openYape((e as Error).message);
        return;
      }
    }
    const payload = {
      items: cart.map((line) => ({ productId: line.product.id, quantity: line.quantity })),
      billing: billingPayload(billing),
      delivery: deliveryPayload(delivery),
    };
    // Paid: the purchase is done, so the attempt and the cart are cleared.
    const finish = () => {
      forgetCheckoutAttempt();
      if (!buyNow) clear();
    };
    if (pay) rememberPayMethod(user?.id, pay);
    try {
      // Until it is paid, retrying (another Yape code, back from Mercado Pago) reuses the same
      // purchase; if it already expired or was cancelled, a new one starts.
      const order = await api
        .createOrder({ ...payload, idempotencyKey: checkoutAttemptKey(payload) })
        .then((existing) => {
          if (existing.status === 'PAYMENT_PENDING') return existing;
          forgetCheckoutAttempt();
          return api.createOrder({ ...payload, idempotencyKey: checkoutAttemptKey(payload) });
        });
      const payment: Payment = await api.createPayment(order.id, provider);
      if (pay === 'YAPE_MP') {
        try {
          await api.payWithYape(payment.id, token);
        } catch (e) {
          // Yape said no: back to the Yape screen, the checkout keeps the cart and every field.
          setYape(null);
          setBusy(false);
          openYape((e as Error).message, e instanceof ApiError && e.status === 429);
          return;
        }
        finish();
        navigate(`/pedido/${order.id}?nuevo=1`);
        return;
      }
      if (pay === 'CARD_MP' && card) {
        try {
          await api.payWithCard(payment.id, card);
        } catch (e) {
          // The token served once: the card is typed again, the rest of the checkout stays.
          setCard(null);
          setBusy(false);
          openCard((e as Error).message);
          return;
        }
        finish();
        navigate(`/pedido/${order.id}?nuevo=1`);
        return;
      }
      if (provider !== 'MANUAL' && payment.paymentUrl) {
        // The cart is emptied when Mercado Pago confirms the payment, not before.
        if (!buyNow) emptyCartWhenPaid(order.id);
        window.location.assign(payment.paymentUrl);
        return;
      }
      finish();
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
    noPayMethods;
  const units = cartUnits(cart);
  // SYSCON does not deliver to homes: pickup in the store or shipping through an agency.
  const methodsList: DeliveryMethod[] = ['PICKUP', 'AGENCY'];

  if (cardScreen.open && cardKey)
    return (
      <div className="container yape-page">
        <div className="yape-card card-card">
          <CardScreen
            publicKey={cardKey}
            amount={subtotal + (shipping ?? 0)}
            email={user?.email}
            error={cardScreen.error}
            onContinue={(filled) => {
              setCard(filled);
              setChoice('CARD_MP');
              setCardScreen({ open: false, error: '' });
            }}
            onCancel={() => setCardScreen({ open: false, error: '' })}
          />
        </div>
      </div>
    );
  if (yapeScreen.open && yapeScreen.error)
    return (
      <div className="container yape-page">
        <YapeRejected
          busy={busy}
          blocked={yapeScreen.blocked ? yapeScreen.error : ''}
          onPay={(form) => {
            setYape(form);
            setYapeScreen({ open: false, error: '', blocked: false, phone: form.phone });
            void submit(form);
          }}
          onOther={() => {
            // Back to the purchase with the card chosen.
            setYape(null);
            setChoice('GATEWAY');
            setYapeScreen({ open: false, error: '', blocked: false, phone: yapeScreen.phone });
          }}
        />
      </div>
    );
  if (yapeScreen.open)
    return (
      <div className="container yape-page">
        <div className="yape-card">
          <YapeScreen
            initial={{ ...emptyYape, phone: yapeScreen.phone }}
            error={yapeScreen.error}
            onContinue={(form) => {
              setYape(form);
              setChoice('YAPE_MP');
              setYapeScreen({ open: false, error: '', blocked: false, phone: form.phone });
            }}
          />
        </div>
      </div>
    );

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
              <p className="co-place-note">
                <span>
                  {delivery.method === 'PICKUP'
                    ? 'Te avisamos cuando tu pedido esté listo; lo retiras con tu DNI.'
                    : 'Lo enviamos cuando se confirma el pago; el flete lo pagas al recoger en la agencia.'}
                </span>
                {shipping !== null && (
                  <span className={shipping === 0 ? 'is-free' : undefined}>
                    {methodCostText(delivery.method, shipping)}
                  </span>
                )}
              </p>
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
            </>
          )}
        </Step>

        <Step title="Medios de pago">
          <div className="co-pay" role="radiogroup" aria-label="Medio de pago">
            {yapeKey && (
              <label
                className={`co-pay-option${pay === 'YAPE_MP' ? ' is-active' : ''}${yapeOverLimit ? ' is-disabled' : ''}`}
              >
                <input
                  type="radio"
                  name="pay"
                  checked={pay === 'YAPE_MP'}
                  disabled={yapeOverLimit}
                  onChange={() => setChoice('YAPE_MP')}
                />
                <span className="co-radio" aria-hidden="true" />
                <span className="co-pay-icon">
                  <PaymentLogo brand="YAPE" />
                </span>
                <span className="co-pay-name">
                  <strong>Yape</strong>
                  {yapeOverLimit && <small>Disponible para compras de hasta S/ 2,000</small>}
                </span>
              </label>
            )}
            {yapeKey && pay === 'YAPE_MP' && yape && (
              <p className="co-pay-chosen">
                Celular {formatPhone(yape.phone)}
                <button type="button" className="co-link" onClick={() => openYape()}>
                  Modificar
                </button>
              </p>
            )}
            {cardChoice && (
              <label className={`co-pay-option${pay === cardChoice ? ' is-active' : ''}`}>
                <input
                  type="radio"
                  name="pay"
                  checked={pay === cardChoice}
                  onChange={() => {
                    setChoice(cardChoice);
                    // "Nueva tarjeta": its fields open right away.
                    if (cardChoice === 'CARD_MP' && !card) openCard();
                  }}
                />
                {/* Like "add a card": a plus until it is chosen. */}
                <span className="co-radio is-add" aria-hidden="true" />
                <span className="co-pay-icon">
                  <CardIcon size={24} />
                </span>
                <strong>
                  {cardChoice === 'CARD_MP' || gateway?.provider === 'MERCADOPAGO'
                    ? 'Tarjeta de crédito o débito'
                    : (gateway?.label ?? '').replace(/^Pagar /, '').replace(/^en/, 'En')}
                </strong>
              </label>
            )}
            {pay === 'CARD_MP' && card && (
              <p className="co-pay-chosen">
                {cardLabel(card)}
                <button type="button" className="co-link" onClick={() => openCard()}>
                  Modificar
                </button>
              </p>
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
                  <span className="co-radio" aria-hidden="true" />
                  <span className="co-pay-icon">{manualText[value].icon}</span>
                  <strong>{manualText[value].title}</strong>
                </label>
              ))}
          </div>
          {pay !== null && pay !== 'GATEWAY' && pay !== 'YAPE_MP' && pay !== 'CARD_MP' && (
            <p className="co-note">
              Al finalizar te mostramos los datos para pagar. Envías tu número de operación y la
              captura; apartamos tus productos y tu pedido se confirma cuando verificamos el pago.
            </p>
          )}
          {methods.loading ? (
            <p className="co-note">Consultando los medios de pago…</p>
          ) : !noPayMethods ? (
            showErrors &&
            !provider && (
              <p className="field-error" role="alert" aria-invalid="true" tabIndex={-1}>
                Elige un medio de pago.
              </p>
            )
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

        <Step
          title="Facturación"
          action={
            billingOpen ? (
              !billingInvalid && (
                <button type="button" className="co-link" onClick={() => setEditBilling(false)}>
                  Listo
                </button>
              )
            ) : (
              <button type="button" className="co-link" onClick={() => setEditBilling(true)}>
                Modificar
              </button>
            )
          }
        >
          {billingOpen ? (
            <>
              <p className="co-note">
                Los usamos para emitir tu comprobante electrónico. Quedan guardados para tus
                próximas compras.
              </p>
              <BillingFields
                type={type}
                form={billing}
                errors={showErrors ? billingErrors : {}}
                onType={(value) => {
                  setEditBilling(true);
                  edited.current = true;
                  setType(value);
                }}
                onChange={updateBilling}
              />
            </>
          ) : (
            <p className="co-summary-line">{billingSummary(billing)}</p>
          )}
        </Step>

        <Step
          title={delivery.method === 'AGENCY' ? 'Quién recoge' : 'Quién retira'}
          action={
            contactOpen ? (
              !contactInvalid && (
                <button type="button" className="co-link" onClick={() => setEditContact(false)}>
                  Listo
                </button>
              )
            ) : (
              <button type="button" className="co-link" onClick={() => setEditContact(true)}>
                Modificar
              </button>
            )
          }
        >
          {contactOpen ? (
            <>
              <DeliveryFields
                form={delivery}
                options={options}
                errors={showErrors ? split.contact : {}}
                onChange={(patch) => {
                  setEditContact(true);
                  updateDelivery(patch);
                }}
                showMethod={false}
                part="contact"
              />
              <p className="co-note">Lo guardamos para tus próximas compras.</p>
            </>
          ) : (
            <p className="co-summary-line">
              {[
                delivery.contactName.trim(),
                `DNI ${delivery.recipientDocument.trim()}`,
                delivery.contactPhone.trim(),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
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
          <span>
            Total <small>(incluye IGV)</small>
          </span>
          <strong>{money(subtotal + (shipping ?? 0))}</strong>
        </div>
        {showErrors && (invalid || !provider) && (
          <p className="notice error" role="alert">
            Completa los datos obligatorios marcados para pagar.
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
        <button
          type="button"
          className="co-submit"
          disabled={busy || blocked}
          onClick={() => void submit()}
        >
          {busy
            ? 'Procesando…'
            : deliveryOptions.error
              ? 'Entrega no disponible'
              : checking || deliveryOptions.loading || !options || methods.loading
                ? 'Verificando disponibilidad…'
                : shipping === null
                  ? 'Elige una forma de entrega'
                  : noPayMethods
                    ? 'Pago no disponible'
                    : 'Pagar y finalizar'}
        </button>
      </aside>
    </div>
  );
}

/** "980806947" → "980 806 947". */
const formatPhone = (phone: string) =>
  phone
    .replace(/\D/g, '')
    .replace(/(\d{3})(?=\d)/g, '$1 ')
    .trim();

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
