import { Link } from 'react-router-dom';
import { deliveryCost } from '../../lib/delivery';
import { api } from '../../services/api';
import { money } from '../../state';
import { useData } from '../../ui';

/** Ends a configured text with one period ("6:00 p. m." does not get a second one). */
const sentence = (text: string) => ` ${text.trim().replace(/\.+$/, '')}.`;

/**
 * The same two ways to receive an order that the checkout offers: pickup in the store or shipping
 * to another province through an agency (freight paid at destination). SYSCON does not deliver to homes.
 */
export function DeliveryPreview() {
  const { data, loading, error, reload } = useData(api.deliveryOptions);
  const pickup = deliveryCost('PICKUP', data);
  const agencies = data?.agency?.agencies ?? [];

  return (
    <section className="product-delivery-preview" aria-label="Entrega y tarifas">
      <h2>Entrega y retiro</h2>
      {loading ? (
        <p role="status">Consultando tarifas de entrega…</p>
      ) : error ? (
        <p role="status">
          No pudimos consultar las tarifas.{' '}
          <button type="button" className="link-button" onClick={reload}>
            Reintentar
          </button>
        </p>
      ) : (
        <ul>
          <li>
            <strong>Retiro en tienda:</strong>{' '}
            {pickup === null ? 'No disponible' : pickup === 0 ? 'Gratis' : money(pickup)}.
            {data?.pickup.address && sentence(data.pickup.address)}
            {data?.pickup.hours && sentence(`Horario: ${data.pickup.hours}`)}
          </li>
          <li>
            <strong>Envío a provincia:</strong>{' '}
            {data?.agency?.enabled
              ? `por agencia${agencies.length ? ` (${agencies.join(', ')})` : ''}; pagas el flete al recoger.`
              : 'No disponible por ahora.'}
          </li>
        </ul>
      )}
      <p>
        Eliges la modalidad en el checkout. Para otros casos,{' '}
        <Link to="/contacto">consulta antes de comprar</Link>.
      </p>
    </section>
  );
}
