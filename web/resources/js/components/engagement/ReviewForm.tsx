import { useId, useState, type FormEvent } from 'react';
import { MAX_COMMENT } from '../../lib/engagement';
import { api } from '../../services/api';
import { useShop } from '../../state';
import { stopPreviewPurchase } from '../shared/PreviewNotice';
import type { ProductReview } from '../../types';
import { StarInput } from './Stars';

/** Writing or editing the review of one bought product (stars required, comment optional). */
export function ReviewForm({
  productId,
  initial,
  onSaved,
  onCancel,
}: {
  productId: string;
  initial?: { rating: number; comment: string | null };
  onSaved: (review: ProductReview) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const { user } = useShop();
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [comment, setComment] = useState(initial?.comment ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (stopPreviewPurchase(user)) return;
    if (!rating) return setError('Elige de 1 a 5 estrellas.');
    setBusy(true);
    setError('');
    try {
      onSaved(await api.saveReview(productId, { rating, comment: comment.trim() }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="review-form" onSubmit={(event) => void submit(event)} noValidate>
      <StarInput name={`${id}-rating`} value={rating} onChange={setRating} />
      <label className="field">
        <span>Cuéntanos qué te pareció (opcional)</span>
        <textarea
          rows={3}
          value={comment}
          maxLength={MAX_COMMENT}
          onChange={(event) => setComment(event.target.value)}
          placeholder="Por ejemplo: calidad, instalación, si lo recomendarías…"
        />
      </label>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <div className="review-form-actions">
        <button type="submit" className="button button-primary" disabled={busy}>
          {busy ? 'Guardando…' : initial ? 'Guardar cambios' : 'Publicar opinión'}
        </button>
        <button type="button" className="button" onClick={onCancel} disabled={busy}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
