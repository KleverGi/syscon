import { useEffect, useRef, useState } from 'react';
import { loadSdk, type CardBrickController } from '../../lib/yape';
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
};

const CONTAINER = 'syscon-card-brick';

/**
 * "Ingresa los datos de tu tarjeta": Mercado Pago's secure card fields (number, expiry, security
 * code, holder and document) inside SYSCON. "Continuar" turns them into a token and returns to the
 * checkout; the card number never reaches SYSCON.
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
  const controller = useRef<CardBrickController | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(error);

  useEffect(() => {
    let live = true;
    loadSdk()
      .then((MercadoPago) =>
        new MercadoPago(publicKey, { locale: 'es-PE' }).bricks().create('cardPayment', CONTAINER, {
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
              live && setProblem('No pudimos mostrar el formulario de tarjeta. Intenta de nuevo.'),
          },
        }),
      )
      .then((brick) => {
        if (live) controller.current = brick;
        else brick.unmount();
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
      controller.current?.unmount();
      controller.current = null;
    };
  }, [publicKey, amount, email]);

  const next = async () => {
    if (!controller.current || busy) return;
    setBusy(true);
    setProblem('');
    try {
      // Validates the fields (the brick marks what is wrong) and returns the token.
      const data = await controller.current.getFormData();
      if (!data?.token) {
        setBusy(false);
        return;
      }
      const extra = await controller.current.getAdditionalData?.().catch(() => undefined);
      onContinue({
        token: data.token,
        paymentMethodId: data.payment_method_id,
        issuerId: data.issuer_id ? String(data.issuer_id) : null,
        installments: Number(data.installments ?? 1) || 1,
        identificationType: data.payer?.identification?.type ?? null,
        identificationNumber: data.payer?.identification?.number ?? null,
        lastFour: extra?.lastFourDigits ?? null,
      });
    } catch {
      setProblem('Revisa los datos de la tarjeta e intenta de nuevo.');
      setBusy(false);
    }
  };

  return (
    <div className="yape-pay card-pay">
      <h1>Ingresa los datos de tu tarjeta</h1>
      {problem && <ErrorBox message={problem} />}
      <div id={CONTAINER} className="card-brick" />
      {!ready && !problem && <p className="yape-hint">Cargando el formulario seguro…</p>}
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
        Los datos de tu tarjeta los recibe Mercado Pago de forma segura; SYSCON no los guarda.
      </p>
    </div>
  );
}

/** "Visa •••• 1234" for the checkout. */
export const cardLabel = (card: CardData) =>
  `${card.paymentMethodId.replace(/^deb/, '').replace(/^./, (c) => c.toUpperCase())}${
    card.lastFour ? ` •••• ${card.lastFour}` : ''
  }`;
