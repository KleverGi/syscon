import { useState, type FormEvent } from 'react';
import { PageHeader } from '../../components/backoffice/PageHeader';
import { ProductThumb } from '../../components/engagement/ProductThumb';
import { Stars } from '../../components/engagement/Stars';
import { questionAdminLabels, ratingLabels } from '../../lib/engagement';
import { formatDateTime } from '../../lib/orders';
import { api } from '../../services/api';
import type { ProductQuestion, ProductReview, QuestionStatus } from '../../types';
import { Empty, ErrorBox, Loading, useData } from '../../ui';
import '../../../css/engagement.css';

type Tab = 'questions' | 'reviews';

const customerName = (customer?: { email: string; name: string | null }) =>
  customer ? (customer.name ? `${customer.name} (${customer.email})` : customer.email) : '';

function AnswerForm({ question, onDone }: { question: ProductQuestion; onDone: () => void }) {
  const [text, setText] = useState(question.answer ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (text.trim().length < 2) return setError('Escribe la respuesta.');
    setBusy(true);
    setError('');
    try {
      await api.answerQuestion(question.id, text.trim());
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="form-stack" onSubmit={(event) => void submit(event)} noValidate>
      <label className="field">
        <span>Respuesta (se publica en la página del producto)</span>
        <textarea
          rows={3}
          value={text}
          maxLength={1000}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="button button-primary" disabled={busy}>
        {busy
          ? 'Publicando…'
          : question.status === 'ANSWERED'
            ? 'Corregir respuesta'
            : 'Responder y publicar'}
      </button>
    </form>
  );
}

function QuestionsPanel() {
  const [status, setStatus] = useState<QuestionStatus | ''>('PENDING');
  const { data, loading, error, reload } = useData(
    () => api.adminQuestions(status || undefined),
    [status],
  );
  const [failure, setFailure] = useState('');
  const hide = async (id: string) => {
    setFailure('');
    try {
      await api.hideQuestion(id);
      reload();
    } catch (e) {
      setFailure((e as Error).message);
    }
  };
  return (
    <>
      <label className="browser-select feedback-filter">
        <span>Mostrar:</span>
        <select value={status} onChange={(e) => setStatus(e.target.value as QuestionStatus | '')}>
          <option value="PENDING">Pendientes</option>
          <option value="ANSWERED">Respondidas</option>
          <option value="HIDDEN">Ocultas</option>
          <option value="">Todas</option>
        </select>
      </label>
      {failure && <ErrorBox message={failure} />}
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox message={error} retry={reload} />
      ) : !data?.length ? (
        <Empty title="Sin preguntas" text="No hay preguntas con este filtro." />
      ) : (
        <ul className="engagement-list">
          {data.map((q) => (
            <li key={q.id} className="bo-card engagement-item">
              <ProductThumb product={q.product} />
              <div className="engagement-body">
                <p className="engagement-question">{q.question}</p>
                <p className="engagement-meta">
                  <span className={`engagement-status is-${q.status.toLowerCase()}`}>
                    {questionAdminLabels[q.status]}
                  </span>
                  {customerName(q.customer)} · {formatDateTime(q.askedAt)}
                </p>
                {q.answer && q.status !== 'PENDING' && (
                  <p className="engagement-answer">
                    <strong>Respuesta:</strong> {q.answer}
                  </p>
                )}
                <AnswerForm question={q} onDone={reload} />
                {q.status !== 'HIDDEN' && (
                  <button type="button" className="link-button" onClick={() => void hide(q.id)}>
                    Ocultar pregunta (no se publica)
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function ReviewsPanel() {
  const { data, loading, error, reload } = useData(api.adminReviews);
  const [failure, setFailure] = useState('');
  const toggle = async (review: ProductReview) => {
    setFailure('');
    try {
      await api.setReviewHidden(review.id, !review.hidden);
      reload();
    } catch (e) {
      setFailure((e as Error).message);
    }
  };
  return (
    <>
      {failure && <ErrorBox message={failure} />}
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox message={error} retry={reload} />
      ) : !data?.length ? (
        <Empty title="Sin opiniones" text="Los clientes aún no han opinado sobre los productos." />
      ) : (
        <ul className="engagement-list">
          {data.map((review) => (
            <li key={review.id} className="bo-card engagement-item">
              <ProductThumb product={review.product} />
              <div className="engagement-body">
                <p className="engagement-rating">
                  <Stars value={review.rating} size={18} />
                  <strong>{ratingLabels[review.rating]}</strong>
                </p>
                {review.comment && <p className="engagement-comment">{review.comment}</p>}
                <p className="engagement-meta">
                  {review.hidden && <span className="engagement-status is-hidden">Oculta</span>}
                  {customerName(review.customer)} · {formatDateTime(review.updatedAt)}
                </p>
                <button type="button" className="link-button" onClick={() => void toggle(review)}>
                  {review.hidden ? 'Volver a publicar' : 'Ocultar de la página del producto'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Staff view of what customers say about the products: questions to answer and reviews. */
export function ProductFeedbackAdmin() {
  const [tab, setTab] = useState<Tab>('questions');
  return (
    <>
      <PageHeader
        title="Preguntas y opiniones"
        description="Responde las preguntas de los clientes (se publican en el producto) y oculta las opiniones que no cumplan las normas."
      />
      <div className="engagement-tabs" role="tablist" aria-label="Preguntas y opiniones">
        {(
          [
            ['questions', 'Preguntas'],
            ['reviews', 'Opiniones'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            id={`feedback-tab-${value}`}
            aria-selected={tab === value}
            aria-controls={`feedback-panel-${value}`}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`feedback-panel-${tab}`} aria-labelledby={`feedback-tab-${tab}`}>
        {tab === 'questions' ? <QuestionsPanel /> : <ReviewsPanel />}
      </div>
    </>
  );
}
