import { Link } from 'react-router-dom';
import { formatAverage, sharePercent } from '../../lib/engagement';
import { formatDateTime } from '../../lib/orders';
import { api } from '../../services/api';
import { useShop } from '../../state';
import { ErrorBox, Loading, useData } from '../../ui';
import { Stars } from '../engagement/Stars';
import { PageSection } from '../layout/PageHero';
import '../../../css/engagement.css';

/**
 * "Opiniones del producto": average, how many gave each number of stars and the reviews.
 * Only buyers can write one, from "Opiniones" in their account.
 */
export function ProductReviews({ productId }: { productId: string }) {
  const { user } = useShop();
  const { data, error, loading, reload } = useData(
    () => api.productReviews(productId),
    [productId],
  );

  return (
    <PageSection id="product-reviews" title="Opiniones del producto">
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox message={error} retry={reload} />
      ) : !data?.count ? (
        <p className="reviews-empty">
          Este producto aún no tiene opiniones.{' '}
          {user ? (
            <>
              Si lo compraste, puedes calificarlo en <Link to="/cuenta/opiniones">Opiniones</Link>.
            </>
          ) : (
            'Quienes lo compren podrán calificarlo desde su cuenta.'
          )}
        </p>
      ) : (
        <div className="reviews">
          <div className="reviews-summary">
            <strong className="reviews-average">{formatAverage(data.average ?? 0)}</strong>
            <Stars value={data.average ?? 0} size={20} />
            <span className="reviews-count">
              {data.count} {data.count === 1 ? 'opinión' : 'opiniones'}
            </span>
            <ul className="reviews-bars" aria-label="Opiniones por número de estrellas">
              {(['5', '4', '3', '2', '1'] as const).map((stars) => (
                <li key={stars}>
                  <span>
                    {stars} {stars === '1' ? 'estrella' : 'estrellas'}
                  </span>
                  <span className="reviews-bar" aria-hidden="true">
                    <i
                      style={{ width: `${sharePercent(data.distribution[stars], data.count)}%` }}
                    />
                  </span>
                  <span>{data.distribution[stars]}</span>
                </li>
              ))}
            </ul>
            {user && (
              <Link className="reviews-write" to="/cuenta/opiniones">
                ¿Lo compraste? Escribe tu opinión
              </Link>
            )}
          </div>
          <ul className="reviews-list">
            {data.reviews.map((review) => (
              <li key={review.id}>
                <Stars value={review.rating} />
                {review.comment && <p>{review.comment}</p>}
                <small>
                  {review.author} · {formatDateTime(review.createdAt)}
                  {review.edited && ' · Editada'}
                </small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </PageSection>
  );
}
