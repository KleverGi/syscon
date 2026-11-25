import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AccountLayout } from '../components/account/AccountLayout';
import { ProductThumb } from '../components/engagement/ProductThumb';
import { ReviewForm } from '../components/engagement/ReviewForm';
import { Stars } from '../components/engagement/Stars';
import { ratingLabels } from '../lib/engagement';
import { formatDateTime } from '../lib/orders';
import { api } from '../services/api';
import { Empty, ErrorBox, Loading, useData } from '../ui';
import '../../css/storefront.css';
import '../../css/engagement.css';

type Tab = 'pending' | 'done';

/**
 * "Opiniones": products the customer bought and can still review ("Por opinar") and the
 * reviews they wrote, which they can edit.
 */
export function MyReviews() {
  const { data, error, loading, reload } = useData(api.myReviews);
  const [tab, setTab] = useState<Tab | null>(null);
  // Product whose form is open: one at a time.
  const [editing, setEditing] = useState<string | null>(null);
  const [saved, setSaved] = useState('');

  const pending = data?.pending ?? [];
  const reviews = data?.reviews ?? [];
  // Start on the products to review when there are any.
  const current: Tab = tab ?? (pending.length ? 'pending' : 'done');

  const done = (productName: string) => {
    setEditing(null);
    setSaved(`¡Gracias! Guardamos tu opinión sobre ${productName}.`);
    reload();
  };

  return (
    <AccountLayout title="Opiniones">
      <section className="portal-card" aria-labelledby="reviews-title">
        <div className="portal-card-head">
          <div>
            <h2 id="reviews-title">Opiniones</h2>
            <p>Califica los productos que compraste y ayuda a otros clientes a elegir.</p>
          </div>
        </div>
        {saved && (
          <p className="notice" role="status">
            {saved}
          </p>
        )}
        {loading && !data ? (
          <Loading />
        ) : error ? (
          <ErrorBox message={error} retry={reload} />
        ) : (
          <>
            <div className="engagement-tabs" role="tablist" aria-label="Opiniones">
              {(
                [
                  ['pending', `Por opinar (${pending.length})`],
                  ['done', `Mis opiniones (${reviews.length})`],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  id={`reviews-tab-${value}`}
                  aria-selected={current === value}
                  aria-controls={`reviews-panel-${value}`}
                  onClick={() => {
                    setTab(value);
                    setEditing(null);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div
              role="tabpanel"
              id={`reviews-panel-${current}`}
              aria-labelledby={`reviews-tab-${current}`}
            >
              {current === 'pending' ? (
                pending.length ? (
                  <ul className="engagement-list">
                    {pending.map(({ product, purchasedAt }) => (
                      <li key={product.id} className="engagement-item">
                        <ProductThumb product={product} />
                        <div className="engagement-body">
                          <p className="engagement-meta">
                            Compraste el {formatDateTime(purchasedAt)}
                          </p>
                          {editing === product.id ? (
                            <ReviewForm
                              productId={product.id}
                              onSaved={() => done(product.name)}
                              onCancel={() => setEditing(null)}
                            />
                          ) : (
                            <button
                              type="button"
                              className="button button-primary"
                              onClick={() => {
                                setSaved('');
                                setEditing(product.id);
                              }}
                            >
                              Opinar
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty
                    title="No tienes productos por opinar"
                    text="Cuando recibas una compra podrás calificar sus productos aquí."
                    action={
                      <Link className="button button-primary" to="/cuenta/pedidos">
                        Ver mis compras
                      </Link>
                    }
                  />
                )
              ) : reviews.length ? (
                <ul className="engagement-list">
                  {reviews.map((review) => (
                    <li key={review.id} className="engagement-item">
                      <ProductThumb product={review.product} />
                      <div className="engagement-body">
                        {editing === review.product.id ? (
                          <ReviewForm
                            productId={review.product.id}
                            initial={review}
                            onSaved={() => done(review.product.name)}
                            onCancel={() => setEditing(null)}
                          />
                        ) : (
                          <>
                            <p className="engagement-rating">
                              <Stars value={review.rating} size={18} />
                              <strong>{ratingLabels[review.rating]}</strong>
                            </p>
                            {review.comment && (
                              <p className="engagement-comment">{review.comment}</p>
                            )}
                            <p className="engagement-meta">
                              {review.hidden && (
                                <span className="engagement-status is-hidden">No publicada</span>
                              )}
                              Opinaste el {formatDateTime(review.updatedAt)}
                            </p>
                            {review.hidden && (
                              <p className="engagement-note">
                                SYSCON retiró esta opinión de la página del producto porque no
                                cumple las normas de publicación.
                              </p>
                            )}
                            <button
                              type="button"
                              className="link-button"
                              onClick={() => {
                                setSaved('');
                                setEditing(review.product.id);
                              }}
                            >
                              Editar opinión
                            </button>
                          </>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty
                  title="Aún no escribiste opiniones"
                  text="Tus opiniones sobre los productos que compraste aparecerán aquí."
                />
              )}
            </div>
          </>
        )}
      </section>
    </AccountLayout>
  );
}
