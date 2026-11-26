import {
  deliveryMethodLabels,
  deliveryCost,
  OTHER_AGENCY,
  type DeliveryForm,
} from '../../lib/delivery';
import { money } from '../../state';
import type { DeliveryMethod, DeliveryOptions } from '../../types';

type Errors = Partial<Record<keyof DeliveryForm, string>>;

const costLabel = (cost: number | null) =>
  cost === null ? 'No disponible' : cost === 0 ? 'Gratis' : money(cost);

/**
 * Pickup or shipping, with the costs the platform publishes, and the contact who receives. The
 * checkout shows the place and the contact in separate steps (`part`).
 */
export function DeliveryFields({
  form,
  options,
  errors,
  onChange,
  showMethod = true,
  part = 'all',
}: {
  form: DeliveryForm;
  options: DeliveryOptions | null;
  errors: Errors;
  onChange: (patch: Partial<DeliveryForm>) => void;
  /** False when the method is chosen outside (the checkout's delivery toggle). */
  showMethod?: boolean;
  part?: 'all' | 'place' | 'contact';
}) {
  const showPlace = part !== 'contact';
  const showContact = part !== 'place';
  const home = showPlace && form.method === 'DELIVERY';
  const agency = showPlace && form.method === 'AGENCY';
  const fieldProps = (key: keyof DeliveryForm) => ({
    'aria-invalid': errors[key] ? true : undefined,
    'aria-describedby': errors[key] ? `delivery-${key}-error` : undefined,
  });
  const fieldError = (key: keyof DeliveryForm) =>
    errors[key] && (
      <p className="field-error" id={`delivery-${key}-error`}>
        {errors[key]}
      </p>
    );
  const choices: { value: DeliveryMethod; text: string; enabled: boolean }[] = [
    {
      value: 'PICKUP',
      text: options?.pickup.address
        ? options.pickup.address + (options.pickup.hours ? ' · ' + options.pickup.hours : '')
        : 'Te indicaremos la tienda y el horario al confirmar el pedido.',
      enabled: Boolean(options?.pickup.enabled),
    },
    {
      value: 'DELIVERY',
      text: options?.delivery.enabled
        ? options.delivery.areas
          ? 'Cobertura: ' + options.delivery.areas
          : 'Llevamos tu pedido a la dirección que indiques.'
        : 'No disponible por ahora.',
      enabled: Boolean(options?.delivery.enabled),
    },
  ];

  return (
    <fieldset className="billing-fields">
      <legend className={showMethod && showPlace ? undefined : 'visually-hidden'}>
        {part === 'contact' ? 'Quién retira' : 'Datos de entrega'}
      </legend>
      {showMethod && showPlace && (
        <div className="billing-choice">
          {choices.map((choice) => (
            <label
              key={choice.value}
              className={`billing-option${form.method === choice.value ? ' is-active' : ''}${
                choice.enabled ? '' : ' is-disabled'
              }`}
            >
              <input
                type="radio"
                name="delivery-method"
                value={choice.value}
                checked={form.method === choice.value}
                disabled={!choice.enabled}
                {...fieldProps('method')}
                onChange={() => onChange({ method: choice.value })}
              />
              <span>
                <strong>
                  {deliveryMethodLabels[choice.value]}
                  <em className="billing-option-cost">
                    {options ? costLabel(deliveryCost(choice.value, options)) : '…'}
                  </em>
                </strong>
                {choice.text}
              </span>
            </label>
          ))}
        </div>
      )}
      {showMethod && showPlace && fieldError('method')}
      {showContact && (
        <>
          <p className="flow-note">
            Usaremos el celular para coordinar la entrega o el retiro de tu pedido.
          </p>
          <div className="field-row">
            <label className="field">
              {form.method === 'DELIVERY'
                ? 'Quién recibe (obligatorio)'
                : form.method === 'AGENCY'
                  ? 'Quién recoge en la agencia (obligatorio)'
                  : 'Quién retira (obligatorio)'}
              <input
                value={form.contactName}
                onChange={(event) => onChange({ contactName: event.target.value })}
                maxLength={120}
                autoComplete="name"
                placeholder="Nombres y apellidos"
                {...fieldProps('contactName')}
              />
              {fieldError('contactName')}
            </label>
            <label className="field">
              Celular de contacto (obligatorio)
              <input
                value={form.contactPhone}
                onChange={(event) => onChange({ contactPhone: event.target.value })}
                inputMode="tel"
                maxLength={11}
                autoComplete="tel-national"
                placeholder="9XXXXXXXX"
                {...fieldProps('contactPhone')}
              />
              {fieldError('contactPhone')}
            </label>
          </div>
          {/* Asked for every method: shown in the store or at the agency when handing it over. */}
          <label className="field">
            {form.method === 'PICKUP'
              ? 'DNI de quien retira (obligatorio)'
              : 'DNI de quien recoge (obligatorio)'}
            <input
              value={form.recipientDocument}
              onChange={(event) => onChange({ recipientDocument: event.target.value })}
              maxLength={12}
              inputMode="numeric"
              placeholder={
                form.method === 'PICKUP'
                  ? 'Lo pedimos al entregar tu pedido'
                  : 'La agencia lo pide al entregar'
              }
              {...fieldProps('recipientDocument')}
            />
            {fieldError('recipientDocument')}
          </label>
        </>
      )}
      {agency && (
        <>
          <div className="field-row">
            <label className="field">
              Agencia de transporte (obligatorio)
              <select
                value={form.agency}
                onChange={(event) => onChange({ agency: event.target.value })}
                {...fieldProps('agency')}
              >
                <option value="">Elige una agencia</option>
                {(options?.agency?.agencies ?? []).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
                <option value={OTHER_AGENCY}>Otra (escríbela)</option>
              </select>
              {fieldError('agency')}
            </label>
          </div>
          {form.agency === OTHER_AGENCY && (
            <label className="field">
              Nombre de la agencia (obligatorio)
              <input
                value={form.otherAgency}
                onChange={(event) => onChange({ otherAgency: event.target.value })}
                maxLength={60}
                {...fieldProps('otherAgency')}
              />
              {fieldError('otherAgency')}
            </label>
          )}
          <div className="field-row">
            <label className="field">
              Departamento de destino (obligatorio)
              <select
                value={form.department}
                onChange={(event) => onChange({ department: event.target.value })}
                {...fieldProps('department')}
              >
                <option value="">Elige el departamento</option>
                {(options?.agency?.departments ?? []).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              {fieldError('department')}
            </label>
            <label className="field">
              Provincia o ciudad (obligatorio)
              <input
                value={form.city}
                onChange={(event) => onChange({ city: event.target.value })}
                maxLength={80}
                autoComplete="address-level2"
                placeholder="Ej. Arequipa"
                {...fieldProps('city')}
              />
              {fieldError('city')}
            </label>
          </div>
          <label className="field">
            Agencia o sucursal de destino (obligatorio)
            <input
              value={form.address}
              onChange={(event) => onChange({ address: event.target.value })}
              maxLength={255}
              placeholder="Ej. Shalom Av. Parra 120, Cercado"
              {...fieldProps('address')}
            />
            {fieldError('address')}
          </label>
          <label className="field">
            <span>
              Indicaciones <small>(opcional)</small>
            </span>
            <input
              value={form.reference}
              onChange={(event) => onChange({ reference: event.target.value })}
              maxLength={255}
              placeholder="Ej. Enviar a nombre de otra persona, embalaje especial"
            />
          </label>
          <p className="flow-note">
            Pagas el flete en la agencia al recoger tu pedido. Te avisaremos cuando lo despachemos.
          </p>
        </>
      )}
      {home && (
        <>
          <div className="field-row">
            <label className="field">
              Dirección completa de entrega (obligatorio)
              <input
                value={form.address}
                onChange={(event) => onChange({ address: event.target.value })}
                maxLength={255}
                autoComplete="street-address"
                placeholder="Calle, número, dpto., provincia y departamento"
                {...fieldProps('address')}
              />
              {fieldError('address')}
            </label>
            <label className="field">
              Distrito (obligatorio)
              <input
                value={form.district}
                onChange={(event) => onChange({ district: event.target.value })}
                maxLength={80}
                autoComplete="address-level2"
                placeholder="Ej. Miraflores"
                {...fieldProps('district')}
              />
              {fieldError('district')}
            </label>
          </div>
          <label className="field">
            <span>
              Referencia <small>(opcional)</small>
            </span>
            <input
              value={form.reference}
              onChange={(event) => onChange({ reference: event.target.value })}
              maxLength={255}
              placeholder="Ej. Frente al parque, portón negro"
            />
          </label>
        </>
      )}
    </fieldset>
  );
}
