import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import type { YapeErrors, YapeForm } from '../../lib/yape';
import '../../../css/yape-pay.css';

const CODE_LENGTH = 6;

/**
 * The approval code in six boxes (three and three, as Yape shows it): each digit moves to the next
 * box, Backspace goes back and pasting the whole code fills them all.
 */
function CodeBoxes({
  value,
  invalid,
  onChange,
}: {
  value: string;
  invalid: boolean;
  onChange: (code: string) => void;
}) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  // A cleared box stays empty in its place (a space), so the other digits do not move.
  const digits = value
    .replace(/[^\d ]/g, '')
    .slice(0, CODE_LENGTH)
    .padEnd(CODE_LENGTH, ' ')
    .split('');
  const focus = (index: number) =>
    boxes.current[Math.max(0, Math.min(CODE_LENGTH - 1, index))]?.focus();

  const set = (index: number, digit: string) => {
    const next = [...digits];
    next[index] = digit || ' ';
    onChange(next.join('').trimEnd());
  };
  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace' && digits[index] === ' ' && index > 0) {
      event.preventDefault();
      set(index - 1, '');
      focus(index - 1);
    } else if (event.key === 'ArrowLeft') focus(index - 1);
    else if (event.key === 'ArrowRight') focus(index + 1);
  };
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, CODE_LENGTH);
    if (!pasted) return;
    event.preventDefault();
    onChange(pasted);
    focus(pasted.length);
  };

  return (
    <div className="yape-code" role="group" aria-label="Código de aprobación de 6 dígitos">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(element) => {
            boxes.current[index] = element;
          }}
          className={index === 3 ? 'is-second-half' : undefined}
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          maxLength={1}
          value={digit.trim()}
          aria-label={`Dígito ${index + 1}`}
          aria-invalid={invalid ? true : undefined}
          onChange={(event) => {
            const typed = event.target.value.replace(/\D/g, '').slice(-1);
            set(index, typed);
            if (typed) focus(index + 1);
          }}
          onKeyDown={(event) => onKeyDown(index, event)}
          onPaste={onPaste}
          onFocus={(event) => event.target.select()}
        />
      ))}
    </div>
  );
}

/** Phone number of the customer's Yape and the approval code from the Yape app. */
export function YapeFields({
  form,
  errors,
  onChange,
  codeLabel = 'Código de aprobación',
  info = true,
}: {
  form: YapeForm;
  errors: YapeErrors;
  onChange: (patch: Partial<YapeForm>) => void;
  /** "Ingresa nuevamente el código" after a rejection. */
  codeLabel?: string;
  /** The "Compras por internet" note; left out on the rejection screen. */
  info?: boolean;
}) {
  return (
    <div className="yape-fields">
      <label className="yape-label" htmlFor="yape-phone">
        Tu celular registrado en Yape
      </label>
      <input
        id="yape-phone"
        className="yape-phone"
        inputMode="numeric"
        autoComplete="tel-national"
        maxLength={11}
        placeholder="Ej.: 980 806 947"
        value={form.phone}
        aria-invalid={errors.phone ? true : undefined}
        aria-describedby={errors.phone ? 'yape-phone-error' : undefined}
        onChange={(event) => onChange({ phone: event.target.value })}
      />
      {errors.phone && (
        <p className="field-error" id="yape-phone-error">
          {errors.phone}
        </p>
      )}
      <span className="yape-label">{codeLabel}</span>
      <CodeBoxes
        value={form.otp}
        invalid={Boolean(errors.otp)}
        onChange={(otp) => onChange({ otp })}
      />
      <p className="yape-hint">Encuéntralo en tu app de Yape.</p>
      {errors.otp && <p className="field-error">{errors.otp}</p>}
      {info && (
        <p className="yape-info">
          Verifica en Yape que la opción "Compras por internet" esté activada y que tu límite diario
          es suficiente.
        </p>
      )}
    </div>
  );
}
