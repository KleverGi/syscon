import { useState, type FormEvent } from 'react';
import { YapeFields } from '../checkout/YapeFields';
import { emptyYape, validateYape, yapeToken, type YapeForm } from '../../lib/yape';
import { api } from '../../services/api';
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
 * Pays an existing purchase with Yape (the purchase page, or a retry after a rejected code): the
 * data is charged as soon as the customer presses "Continuar".
 */
export function YapePay({
  orderId,
  publicKey,
  initialError = '',
  onPaid,
}: {
  orderId: string;
  publicKey: string;
  initialError?: string;
  onPaid: () => void;
}) {
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  // A used or rejected code cannot be sent again: a new screen starts with the phone only.
  const [attempt, setAttempt] = useState({ key: 0, form: emptyYape });

  const pay = async (form: YapeForm) => {
    setBusy(true);
    setError('');
    try {
      const token = await yapeToken(publicKey, form);
      const payment = await api.createPayment(orderId, 'YAPE');
      await api.payWithYape(payment.id, token);
      onPaid();
    } catch (e) {
      setError((e as Error).message);
      setAttempt((current) => ({ key: current.key + 1, form: { ...form, otp: '' } }));
      setBusy(false);
    }
  };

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
