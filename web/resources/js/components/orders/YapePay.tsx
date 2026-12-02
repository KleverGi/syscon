import { useState, type FormEvent } from 'react';
import { YapeFields } from '../checkout/YapeFields';
import { emptyYape, validateYape, yapeToken } from '../../lib/yape';
import { api } from '../../services/api';
import { ErrorBox } from '../../ui';

/**
 * "Ingresa la información para pagar": the Yape phone and approval code of a purchase waiting for
 * payment. "Continuar" stays off until both are complete; a rejected code is cleared so the
 * customer types a new one.
 */
export function YapePay({
  orderId,
  publicKey,
  onPaid,
}: {
  orderId: string;
  publicKey: string;
  onPaid: () => void;
}) {
  const [form, setForm] = useState(emptyYape);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const errors = validateYape(form);
  const ready = Object.keys(errors).length === 0;
  // The phone is checked once it has its 9 digits, not while it is being typed.
  const shown = {
    phone: form.phone.replace(/\D/g, '').length >= 9 ? errors.phone : undefined,
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError('');
    try {
      const token = await yapeToken(publicKey, form);
      const payment = await api.createPayment(orderId, 'YAPE');
      await api.payWithYape(payment.id, token);
      onPaid();
    } catch (e) {
      setError((e as Error).message);
      // A used or rejected code cannot be sent again.
      setForm((current) => ({ ...current, otp: '' }));
      setBusy(false);
    }
  };

  return (
    <form className="yape-pay" onSubmit={(event) => void submit(event)} noValidate>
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
