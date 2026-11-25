import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AccountLayout } from '../components/account/AccountLayout';
import { groupByDay } from '../lib/engagement';
import { api } from '../services/api';
import { CloseIcon } from '../components/icons';
import { Empty, ErrorBox, Loading, ProductCard, useData } from '../ui';
import '../../css/storefront.css';
import '../../css/engagement.css';

/** "Historial": the products the customer opened, grouped by day, newest first. */
export function History() {
  const { data, error, loading, reload } = useData(api.history);
  const [removed, setRemoved] = useState<string[]>([]);
  const [failure, setFailure] = useState('');
  const [clearing, setClearing] = useState(false);
  const entries = (data ?? []).filter((entry) => !removed.includes(entry.product.id));

  const forget = async (productId: string) => {
    setFailure('');
    setRemoved((ids) => [...ids, productId]);
    try {
      await api.forgetView(productId);
    } catch (e) {
      setRemoved((ids) => ids.filter((id) => id !== productId));
      setFailure((e as Error).message);
    }
  };
  const clear = async () => {
    setFailure('');
    setClearing(true);
    try {
      await api.clearHistory();
      setRemoved((data ?? []).map((entry) => entry.product.id));
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setClearing(false);
    }
  };

  return (
    <AccountLayout title="Historial">
      <section className="portal-card" aria-labelledby="history-title">
        <div className="portal-card-head">
          <div>
            <h2 id="history-title">Historial</h2>
            <p>Los productos que viste en la tienda, del más reciente al más antiguo.</p>
          </div>
          {entries.length > 0 && (
            <button
              type="button"
              className="button"
              onClick={() => void clear()}
              disabled={clearing}
            >
              {clearing ? 'Borrando…' : 'Borrar historial'}
            </button>
          )}
        </div>
        {failure && <ErrorBox message={failure} />}
        {loading ? (
          <Loading />
        ) : error ? (
          <ErrorBox message={error} retry={reload} />
        ) : entries.length ? (
          groupByDay(entries).map((group) => (
            <section key={group.label} className="history-day" aria-label={group.label}>
              <h3>{group.label}</h3>
              <ul className="history-grid">
                {group.entries.map(({ product }) => (
                  <li key={product.id}>
                    <ProductCard product={product} compact />
                    <button
                      type="button"
                      className="history-remove"
                      onClick={() => void forget(product.id)}
                      aria-label={`Quitar ${product.name} del historial`}
                      title="Quitar del historial"
                    >
                      <CloseIcon />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        ) : (
          <Empty
            title="Tu historial está vacío"
            text="Los productos que veas aparecerán aquí para que los encuentres fácilmente."
            action={
              <Link className="button button-primary" to="/catalogo">
                Explorar productos
              </Link>
            }
          />
        )}
      </section>
    </AccountLayout>
  );
}
