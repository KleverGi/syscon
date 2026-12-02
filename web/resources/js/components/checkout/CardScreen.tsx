import { useEffect, useRef, useState } from 'react';
import { CardIcon } from '../icons';
import { loadSdk, type CardBrickController, type MercadoPagoConstructor } from '../../lib/yape';
import { api, type SavedCard } from '../../services/api';
import { ErrorBox } from '../../ui';
import '../../../css/yape-pay.css';

/** The card as the checkout keeps it until "Pagar y finalizar": a single-use token, not the number. */
export type CardData = {
  token: string;
  paymentMethodId: string;
  issuerId: string | null;
  installments: number;
  identificationType: string | null;
  identificationNumber: string | null;
  lastFour: string | null;
  /** Paying with a card saved in Mercado Pago (its security code made the token). */
  savedCardId?: string | null;
  /** Save this new card in Mercado Pago once the charge is approved. */
  saveCard?: boolean;
};

const BRICK = 'syscon-card-brick';
const CVV = 'syscon-card-cvv';

const brand = (paymentMethodId: string) =>
  paymentMethodId.replace(/^deb/, '').replace(/^./, (c) => c.toUpperCase());

type Sdk = InstanceType<MercadoPagoConstructor>;

/**
 * "Ingresa los datos de tu tarjeta": the account's saved cards (only the security code is asked)
 * or a new card in Mercado Pago's secure fields, which can be saved for the next purchases.
 * "Continuar" turns them into a token and returns to the checkout; no card number reaches SYSCON.
 */
export function CardScreen({
  publicKey,
  amount,
  email,
  error = '',
  onContinue,
  onCancel,
}: {
  publicKey: string;
  amount: number;
  email?: string;
  error?: string;
  onContinue: (card: CardData) => void;
  onCancel: () => void;
}) {
  const [saved, setSaved] = useState<SavedCard[] | null>(null);
  // A saved card's id, or "new".
  const [mode, setMode] = useState<string | null>(null);
  const [saveCard, setSaveCard] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(error);
  const brick = useRef<CardBrickController | null>(null);
  const sdk = useRef<Sdk | null>(null);

  useEffect(() => {
    api
      .savedCards()
      .then((cards) => {
        setSaved(cards);
        setMode((current) => current ?? cards[0]?.id ?? 'new');
      })
      .catch(() => {
        setSaved([]);
        setMode((current) => current ?? 'new');
      });
  }, []);

  // The fields of the chosen option: the whole card form, or only the security code.
  useEffect(() => {
    if (!mode) return;
    let live = true;
    let unmount: (() => void) | null = null;
    setReady(false);
    loadSdk()
      .then(async (MercadoPago) => {
        sdk.current ??= new MercadoPago(publicKey, { locale: 'es-PE' });
        if (mode === 'new') {
          const controller = await sdk.current.bricks().create('cardPayment', BRICK, {
            initialization: { amount, payer: email ? { email } : undefined },
            customization: {
              // One payment, no installments: the price shown is what is charged.
              paymentMethods: { minInstallments: 1, maxInstallments: 1 },
              // SYSCON's own "Continuar" sends the form; the brick's button and title are hidden.
              visual: { hidePaymentButton: true, hideFormTitle: true },
            },
            callbacks: {
              onReady: () => live && setReady(true),
              onSubmit: () => Promise.resolve(),
              onError: () =>
                live &&
                setProblem('No pudimos mostrar el formulario de tarjeta. Intenta de nuevo.'),
            },
          });
          brick.current = controller;
          unmount = () => controller.unmount();
        } else {
          const field = sdk.current.fields.create('securityCode', { placeholder: 'CVV' });
          field.mount(CVV);
          unmount = () => field.unmount();
          setReady(true);
        }
        if (!live) unmount();
      })
      .catch(
        () =>
          live &&
          setProblem(
            'No pudimos conectar con Mercado Pago. Revisa tu conexión e intenta de nuevo.',
          ),
      );
    return () => {
      live = false;
      unmount?.();
      brick.current = null;
    };
  }, [mode, publicKey, amount, email]);

  const next = async () => {
    if (busy || !ready || !mode) return;
    setBusy(true);
    setProblem('');
    try {
      if (mode === 'new') {
        // Validates the fields (the brick marks what is wrong) and returns the token.
        const data = await brick.current?.getFormData();
        if (!data?.token) {
          setBusy(false);
          return;
        }
        const extra = await brick.current?.getAdditionalData?.().catch(() => undefined);
        onContinue({
          token: data.token,
          paymentMethodId: data.payment_method_id,
          issuerId: data.issuer_id ? String(data.issuer_id) : null,
          installments: Number(data.installments ?? 1) || 1,
          identificationType: data.payer?.identification?.type ?? null,
          identificationNumber: data.payer?.identification?.number ?? null,
          lastFour: extra?.lastFourDigits ?? null,
          saveCard,
        });
        return;
      }
      const card = saved?.find((item) => item.id === mode);
      const token = card && (await sdk.current?.fields.createCardToken({ cardId: card.id }));
      if (!card || !token?.id) throw new Error('cvv');
      onContinue({
        token: token.id,
        paymentMethodId: card.paymentMethodId,
        issuerId: card.issuerId,
        installments: 1,
        identificationType: null,
        identificationNumber: null,
        lastFour: card.lastFour,
        savedCardId: card.id,
      });
    } catch {
      setProblem(
        mode === 'new'
          ? 'Revisa los datos de la tarjeta e intenta de nuevo.'
          : 'Revisa el código de seguridad de la tarjeta (CVV) e intenta de nuevo.',
      );
      setBusy(false);
    }
  };

  const remove = async (card: SavedCard) => {
    setBusy(true);
    setProblem('');
    try {
      const cards = await api.deleteSavedCard(card.id);
      setSaved(cards);
      if (mode === card.id) setMode(cards[0]?.id ?? 'new');
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="yape-pay card-pay">
      <h1>Ingresa los datos de tu tarjeta</h1>
      {problem && <ErrorBox message={problem} />}
      {saved === null ? (
        <p className="yape-hint">Cargando…</p>
      ) : (
        <div className="card-options" role="radiogroup" aria-label="Tarjeta">
          {saved.map((card) => (
            <div key={card.id} className={`card-option${mode === card.id ? ' is-active' : ''}`}>
              <label>
                <input
                  type="radio"
                  name="card"
                  checked={mode === card.id}
                  onChange={() => setMode(card.id)}
                />
                <span className="card-option-icon">
                  <CardIcon size={20} />
                </span>
                <span>
                  <strong>
                    {brand(card.paymentMethodId)} •••• {card.lastFour}
                  </strong>
                  <small>
                    Vence {String(card.expirationMonth).padStart(2, '0')}/
                    {String(card.expirationYear).slice(-2)}
                  </small>
                </span>
              </label>
              <button
                type="button"
                className="link-button"
                disabled={busy}
                onClick={() => void remove(card)}
              >
                Eliminar
              </button>
              {mode === card.id && (
                <div className="card-cvv">
                  <span className="yape-label">Código de seguridad</span>
                  <div id={CVV} className="card-cvv-field" />
                </div>
              )}
            </div>
          ))}
          {saved.length > 0 && (
            <div className={`card-option${mode === 'new' ? ' is-active' : ''}`}>
              <label>
                <input
                  type="radio"
                  name="card"
                  checked={mode === 'new'}
                  onChange={() => setMode('new')}
                />
                <span className="card-option-icon">+</span>
                <strong>Nueva tarjeta</strong>
              </label>
            </div>
          )}
        </div>
      )}
      {mode === 'new' && (
        <>
          <div id={BRICK} className="card-brick" />
          <label className="card-save">
            <input
              type="checkbox"
              checked={saveCard}
              onChange={(event) => setSaveCard(event.target.checked)}
            />
            Guardar esta tarjeta para mis próximas compras
          </label>
        </>
      )}
      {mode && !ready && !problem && <p className="yape-hint">Cargando el formulario seguro…</p>}
      <div className="card-actions">
        <button type="button" className="link-button" onClick={onCancel} disabled={busy}>
          Volver
        </button>
        <button
          type="button"
          className="yape-continue"
          disabled={!ready || busy}
          onClick={() => void next()}
        >
          {busy ? 'Verificando…' : 'Continuar'}
        </button>
      </div>
      <p className="yape-hint">
        Los datos de tu tarjeta los recibe Mercado Pago de forma segura; SYSCON no los guarda. Las
        tarjetas guardadas quedan en Mercado Pago y puedes eliminarlas cuando quieras.
      </p>
    </div>
  );
}

/** "Visa •••• 1234" for the checkout. */
export const cardLabel = (card: CardData) =>
  `${brand(card.paymentMethodId)}${card.lastFour ? ` •••• ${card.lastFour}` : ''}`;
