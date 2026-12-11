import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatAverage, sharePercent, timeAgo } from '../../lib/engagement';
import { formatDateTime } from '../../lib/orders';
import { api } from '../../services/api';
import { useShop } from '../../state';
import type { PublicReview } from '../../types';
import { ErrorBox, Loading, useData } from '../../ui';
import { Stars } from '../engagement/Stars';
import { PageSection } from '../layout/PageHero';
import '../../../css/engagement.css';

type Sort = 'best' | 'recent' | 'worst';
const SORTS: Record<Sort, string> = {
  best: 'Mejor calificadas',
  recent: 'Más recientes',
  worst: 'Peor calificadas',
};
/** Reviews shown before "Ver más opiniones". */
const PAGE = 5;

const newest = (a: PublicReview, b: PublicReview) => b.createdAt.localeCompare(a.createdAt);
const sorters: Record<Sort, (a: PublicReview, b: PublicReview) => number> = {
  best: (a, b) => b.rating - a.rating || newest(a, b),
  recent: newest,
  worst: (a, b) => a.rating - b.rating || newest(a, b),
};

/**
 * "Opiniones del producto": average, how many gave each number of stars and the reviews, best
 * rated first. Only buyers can write one, from "Opiniones" in their account.
 */
export function ProductReviews({ productId }: { productId: string }) {
  const { user } = useShop();
  const { data, error, loading, reload } = useData(
    () => api.productReviews(productId),
    [productId],
  );
  const [sort, setSort] = useState<Sort>('best');
  const [stars, setStars] = useState(0);
  const [shown, setShown] = useState(PAGE);

  const reviews = useMemo(
    () =>
      (data?.reviews ?? [])
        .filter((review) => !stars || review.rating === stars)
        .sort(sorters[sort]),
    [data, sort, stars],
  );
  const comments = reviews.filter((review) => review.comment).length;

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
            <div className="reviews-score">
              <strong className="reviews-average">{formatAverage(data.average ?? 0)}</strong>
              <span>
                <Stars value={data.average ?? 0} size={20} />
                <span className="reviews-count">
                  {data.count} {data.count === 1 ? 'calificación' : 'calificaciones'}
                </span>
              </span>
            </div>
            <ul className="reviews-bars" aria-label="Calificaciones por número de estrellas">
              {(['5', '4', '3', '2', '1'] as const).map((value) => (
                <li key={value}>
                  <span className="reviews-bar" aria-hidden="true">
                    <i
                      style={{ width: `${sharePercent(data.distribution[value], data.count)}%` }}
                    />
                  </span>
                  <span>
                    {value} ★<span className="visually-hidden">: {data.distribution[value]}</span>
                  </span>
                </li>
              ))}
            </ul>
            {user && (
              <Link className="reviews-write" to="/cuenta/opiniones">
                ¿Lo compraste? Escribe tu opinión
              </Link>
            )}
          </div>

          <div className="reviews-main">
            <div className="reviews-filters">
              <label>
                <span className="visually-hidden">Ordenar</span>
                <select
                  value={sort}
                  onChange={(event) => {
                    setSort(event.target.value as Sort);
                    setShown(PAGE);
                  }}
                >
                  {(Object.keys(SORTS) as Sort[]).map((key) => (
                    <option key={key} value={key}>
                      {SORTS[key]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="visually-hidden">Calificación</span>
                <select
                  value={stars}
                  onChange={(event) => {
                    setStars(Number(event.target.value));
                    setShown(PAGE);
                  }}
                >
                  <option value={0}>Todas las calificaciones</option>
                  {[5, 4, 3, 2, 1].map((value) => (
                    <option key={value} value={value}>
                      {value} {value === 1 ? 'estrella' : 'estrellas'}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <h3 className="reviews-title">Opiniones</h3>
            <p className="reviews-count">
              {comments} {comments === 1 ? 'comentario' : 'comentarios'}
            </p>
            {reviews.length ? (
              <ul className="reviews-list">
                {reviews.slice(0, shown).map((review) => (
                  <li key={review.id}>
                    <div className="reviews-item-head">
                      <Stars value={review.rating} />
                      <time dateTime={review.createdAt} title={formatDateTime(review.createdAt)}>
                        {review.author} <span aria-hidden="true">|</span>{' '}
                        {timeAgo(review.createdAt)}
                      </time>
                    </div>
                    {review.comment && <p>{review.comment}</p>}
                    {review.edited && <small>Editada</small>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="reviews-empty">No hay opiniones con esa calificación.</p>
            )}
            {reviews.length > shown && (
              <button
                type="button"
                className="reviews-more"
                onClick={() => setShown((value) => value + PAGE)}
              >
                Ver más opiniones
              </button>
            )}
          </div>
        </div>
      )}
    </PageSection>
  );
}
