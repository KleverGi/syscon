import { useState, type FormEvent } from 'react';
import { YapeFields } from '../checkout/YapeFields';
import { emptyYape, validateYape, yapeToken } from '../../lib/yape';
import { api } from '../../services/api';
import { ErrorBox } from '../../ui';

/**
 * Pays a purchase still waiting for payment with Yape through Mercado Pago: a new approval code is
 * a new attempt, so a rejected code (expired, over the limit) can be retried here.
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
  const [form, setForm] = useState(emptyYape);
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  const errors = validateYape(form);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (Object.keys(errors).length) {
      setShowErrors(true);
      return;
    }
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
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="yape-pay form-stack" onSubmit={(event) => void submit(event)} noValidate>
      <h3 className="flow-subtitle">Paga con Yape</h3>
      {error && <ErrorBox message={error} />}
      <YapeFields
        form={form}
        errors={showErrors ? errors : {}}
        onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
      />
      <button type="submit" className="flow-button" disabled={busy}>
        {busy ? 'Confirmando con Yape…' : 'Pagar con Yape'}
      </button>
    </form>
  );
}
