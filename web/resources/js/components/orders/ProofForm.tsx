import { useState, type FormEvent } from 'react';
import { PaymentLogo } from '../checkout/PaymentLogo';
import { manualMethods, type ManualMethod } from '../../lib/sales';
import { api } from '../../services/api';
import type { Payment } from '../../types';
import { ErrorBox } from '../../ui';
import '../../../css/payment-proof.css';

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';

/**
 * After paying by Yape, the customer sends the operation number and a
 * screenshot. The stock is set aside then, and SYSCON checks the payment.
 */
export function ProofForm({
  payment,
  onSent,
  initialMethod = 'YAPE',
}: {
  payment: Payment;
  onSent: () => void;
  /** What the customer picked at checkout. */
  initialMethod?: ManualMethod;
}) {
  const [method, setMethod] = useState<ManualMethod>(initialMethod);
  const [operation, setOperation] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const number = operation.trim();
    if (!/^[A-Za-z0-9-]{4,40}$/.test(number))
      return setError('Escribe el número de operación (de 4 a 40 letras o números).');
    if (!file) return setError('Adjunta la captura o el PDF del pago.');
    if (file.size > MAX_BYTES) return setError('La captura no puede pesar más de 5 MB.');
    setBusy(true);
    setError('');
    try {
      await api.submitProof(payment.id, { method, operationNumber: number, proof: file });
      onSent();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="proof-form form-stack" onSubmit={(event) => void submit(event)} noValidate>
      <h3 className="flow-subtitle">¿Ya pagaste? Envía tu comprobante</h3>
      {/* With a single method there is nothing to choose. */}
      {manualMethods.length > 1 && (
        <fieldset className="proof-methods">
          <legend>¿Cómo pagaste?</legend>
          {manualMethods.map((item) => (
            <label key={item.value} className="proof-method">
              <input
                type="radio"
                name="proof-method"
                value={item.value}
                checked={method === item.value}
                onChange={() => setMethod(item.value)}
              />
              <PaymentLogo brand={item.value} size={26} />
              {item.label}
            </label>
          ))}
        </fieldset>
      )}
      <label className="field">
        <span>Número de operación</span>
        <input
          value={operation}
          onChange={(event) => setOperation(event.target.value)}
          maxLength={40}
          autoComplete="off"
          placeholder="Aparece en tu app o constancia"
        />
      </label>
      <label className="field">
        <span>Captura o PDF del pago (máx. 5 MB)</span>
        <input
          type="file"
          accept={ACCEPT}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </label>
      {error && <ErrorBox message={error} />}
      <button type="submit" className="flow-button" disabled={busy}>
        {busy ? 'Enviando…' : 'Enviar comprobante'}
      </button>
      <p className="flow-note">
        Al enviarlo apartamos tus productos mientras verificamos el pago; luego tu compra pasa a ser
        un pedido.
      </p>
    </form>
  );
}
