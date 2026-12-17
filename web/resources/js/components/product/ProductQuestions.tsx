import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MAX_QUESTION } from '../../lib/engagement';
import { formatDateTime } from '../../lib/orders';
import { api } from '../../services/api';
import { useShop } from '../../state';
import { stopPreviewPurchase } from '../shared/PreviewNotice';
import { ErrorBox, Loading, useData } from '../../ui';
import { PageSection } from '../layout/PageHero';
import '../../../css/engagement.css';

/**
 * "Preguntas": signed-in customers ask about the product; SYSCON answers from the backoffice
 * and only answered questions are shown here.
 */
export function ProductQuestions({ productId }: { productId: string }) {
  const { user } = useShop();
  const location = useLocation();
  const { data, error, loading, reload } = useData(
    () => api.productQuestions(productId),
    [productId],
  );
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [sent, setSent] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (stopPreviewPurchase(user)) return;
    const text = question.trim();
    if (text.length < 5) return setFailure('Escribe tu pregunta (al menos 5 caracteres).');
    setBusy(true);
    setFailure('');
    try {
      await api.askQuestion(productId, text);
      setQuestion('');
      setSent(true);
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageSection id="product-questions" title="Preguntas">
      {user ? (
        <form className="questions-form" onSubmit={(event) => void submit(event)} noValidate>
          <label htmlFor="product-question">¿Qué quieres saber de este producto?</label>
          <div className="questions-form-row">
            <textarea
              id="product-question"
              rows={2}
              value={question}
              maxLength={MAX_QUESTION}
              onChange={(event) => {
                setQuestion(event.target.value);
                setSent(false);
              }}
              placeholder="Escribe tu pregunta…"
            />
            <button type="submit" className="flow-button" disabled={busy}>
              {busy ? 'Enviando…' : 'Preguntar'}
            </button>
          </div>
          {failure && (
            <p className="notice error" role="alert">
              {failure}
            </p>
          )}
          {sent && (
            <p className="notice" role="status">
              Enviamos tu pregunta. Te responderemos pronto; puedes ver la respuesta en{' '}
              <Link to="/cuenta/preguntas">Preguntas</Link>.
            </p>
          )}
        </form>
      ) : (
        <p className="questions-login">
          <Link to="/ingresar" state={{ from: location.pathname }}>
            Inicia sesión
          </Link>{' '}
          para preguntar sobre este producto.
        </p>
      )}
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox message={error} retry={reload} />
      ) : data?.length ? (
        <>
          <h3 className="questions-title">Últimas preguntas</h3>
          <ul className="questions-list">
            {data.map((q) => (
              <li key={q.id}>
                <p className="questions-question">{q.question}</p>
                <p className="questions-answer">
                  {q.answer} <small>{formatDateTime(q.answeredAt)}</small>
                </p>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="questions-empty">Nadie ha preguntado todavía. ¡Haz la primera pregunta!</p>
      )}
    </PageSection>
  );
}
