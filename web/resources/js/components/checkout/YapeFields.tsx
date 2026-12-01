import '../../../css/checkout-steps.css';
import type { YapeErrors, YapeForm } from '../../lib/yape';

/** Phone number and approval code of the customer's Yape (paid through Mercado Pago). */
export function YapeFields({
  form,
  errors,
  onChange,
}: {
  form: YapeForm;
  errors: YapeErrors;
  onChange: (patch: Partial<YapeForm>) => void;
}) {
  return (
    <div className="yape-fields">
      <label className="field">
        <span>Celular de tu Yape</span>
        <input
          inputMode="numeric"
          autoComplete="tel-national"
          maxLength={11}
          placeholder="987 654 321"
          value={form.phone}
          aria-invalid={errors.phone ? true : undefined}
          onChange={(event) => onChange({ phone: event.target.value })}
        />
        {errors.phone && <small className="field-error">{errors.phone}</small>}
      </label>
      <label className="field">
        <span>Código de aprobación</span>
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          placeholder="6 dígitos"
          value={form.otp}
          aria-invalid={errors.otp ? true : undefined}
          onChange={(event) => onChange({ otp: event.target.value })}
        />
        {errors.otp && <small className="field-error">{errors.otp}</small>}
      </label>
      <p className="co-note">
        Abre tu app Yape, toca <strong>Código de aprobación</strong> en el menú y escríbelo aquí. El
        código cambia cada pocos minutos: ingrésalo justo antes de pagar.
      </p>
    </div>
  );
}
