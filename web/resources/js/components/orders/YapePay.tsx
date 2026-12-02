import { useState, type FormEvent } from 'react';
import { PaymentLogo } from '../checkout/PaymentLogo';
import { YapeFields } from '../checkout/YapeFields';
import { emptyYape, validateYape, yapeToken, type YapeForm } from '../../lib/yape';
import { api, ApiError } from '../../services/api';
import { ErrorBox } from '../../ui';

/**
 * "Ingresa la información para pagar": the Yape phone and approval code. "Continuar" stays off
 * until both are complete. What happens next is up to the caller: the checkout keeps the data and
 * goes back to the purchase; the purchase page charges it at once.
 */
export function YapeScreen({
  initial = emptyYape,
  error = '',
  busy = false,
  onContinue,
}: {
  initial?: YapeForm;
  error?: string;
  busy?: boolean;
  onContinue: (form: YapeForm) => void;
}) {
  const [form, setForm] = useState(initial);
  const errors = validateYape(form);
  const ready = Object.keys(errors).length === 0;
  // The phone is checked once it has its 9 digits, not while it is being typed.
  const shown = {
    phone: form.phone.replace(/\D/g, '').length >= 9 ? errors.phone : undefined,
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy && ready) onContinue(form);
  };

  return (
    <form className="yape-pay" onSubmit={submit} noValidate>
      <h1>Ingresa la información para pagar</h1>
      <YapeFields
        form={form}
        errors={shown}
        onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
      />
      {error && <ErrorBox message={error} />}
      <button type="submit" className="yape-continue" disabled={!ready || busy}>
        {busy ? 'Confirmando con Yape…' : 'Continuar'}
      </button>
    </form>
  );
}

/**
 * Yape could not take the payment: "Se rechazó el pago con Yape / Elige otro medio de pago", the
 * phone and a new code to try again with "Pagar", or "Pagar de otra forma" (card).
 */
export function YapeRejected({
  busy = false,
  blocked = '',
  onPay,
  onOther,
}: {
  busy?: boolean;
  /** Too many rejections: why Yape cannot be tried again for now (no retry form). */
  blocked?: string;
  onPay: (form: YapeForm) => void;
  onOther: () => void;
}) {
  // Both start empty: the retry may be with another person's Yape, not the same number.
  const [form, setForm] = useState<YapeForm>(emptyYape);
  const errors = validateYape(form);
  const ready = Object.keys(errors).length === 0;
  const shown = {
    phone: form.phone.replace(/\D/g, '').length >= 9 ? errors.phone : undefined,
  };

  return (
    <div className="yape-rejected">
      <div className="yape-rejected-head" role="alert">
        <span className="yape-rejected-icon" aria-hidden="true">
          <PaymentLogo brand="YAPE" size={44} />
          <b>!</b>
        </span>
        <p>Se rechazó el pago con Yape</p>
        <h1>Elige otro medio de pago</h1>
        {blocked && <p className="yape-rejected-note">{blocked}</p>}
      </div>
      {!blocked && (
        <form
          className="yape-rejected-retry"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (!busy && ready) onPay(form);
          }}
          noValidate
        >
          <YapeFields
            form={form}
            errors={shown}
            onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
            codeLabel="Ingresa nuevamente el código"
            info={false}
          />
          <button type="submit" className="yape-continue" disabled={!ready || busy}>
            {busy ? 'Pagando…' : 'Pagar'}
          </button>
        </form>
      )}
      <button type="button" className="yape-other-way" onClick={onOther} disabled={busy}>
        Pagar de otra forma
      </button>
    </div>
  );
}

/**
 * Pays an existing purchase with Yape (the purchase page, or a retry after a rejected code): the
 * data is charged as soon as the customer presses "Continuar".
 */
export function YapePay({
  orderId,
  publicKey,
  initialError = '',
  initialBlocked = false,
  onPaid,
  onOther,
}: {
  orderId: string;
  publicKey: string;
  initialError?: string;
  /** The error came from the rejection limit (HTTP 429). */
  initialBlocked?: boolean;
  onPaid: () => void;
  /** "Pagar de otra forma" after a rejection. */
  onOther: () => void;
}) {
  const [error, setError] = useState(initialError);
  const [blocked, setBlocked] = useState(initialBlocked ? initialError : '');
  const [busy, setBusy] = useState(false);
  // A used or rejected code cannot be sent again: a new screen starts with the phone only.
  const [attempt, setAttempt] = useState({ key: 0, form: emptyYape });

  const pay = async (form: YapeForm) => {
    setBusy(true);
    try {
      const token = await yapeToken(publicKey, form);
      const payment = await api.createPayment(orderId, 'YAPE');
      await api.payWithYape(payment.id, token);
      onPaid();
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && e.status === 429) setBlocked(e.message);
      setAttempt((current) => ({ key: current.key + 1, form: { ...form, otp: '' } }));
      setBusy(false);
    }
  };

  // After a rejection, the model screen: try again with a new code or pay another way.
  if (error)
    return (
      <YapeRejected
        key={attempt.key}
        busy={busy}
        blocked={blocked}
        onPay={(form) => void pay(form)}
        onOther={onOther}
      />
    );
  return (
    <YapeScreen
      key={attempt.key}
      initial={attempt.form}
      error={error}
      busy={busy}
      onContinue={(form) => void pay(form)}
    />
  );
}
