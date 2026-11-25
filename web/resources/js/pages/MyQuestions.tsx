import { Link } from 'react-router-dom';
import { AccountLayout } from '../components/account/AccountLayout';
import { ProductThumb } from '../components/engagement/ProductThumb';
import { questionStatusLabels } from '../lib/engagement';
import { formatDateTime } from '../lib/orders';
import { api } from '../services/api';
import { Empty, ErrorBox, Loading, useData } from '../ui';
import '../../css/storefront.css';
import '../../css/engagement.css';

/** "Preguntas": what the customer asked on product pages and the answers from SYSCON. */
export function MyQuestions() {
  const { data, error, loading, reload } = useData(api.myQuestions);
  return (
    <AccountLayout title="Preguntas">
      <section className="portal-card" aria-labelledby="questions-title">
        <div className="portal-card-head">
          <div>
            <h2 id="questions-title">Preguntas</h2>
            <p>Las preguntas que hiciste sobre productos y sus respuestas.</p>
          </div>
        </div>
        {loading ? (
          <Loading />
        ) : error ? (
          <ErrorBox message={error} retry={reload} />
        ) : data?.length ? (
          <ul className="engagement-list">
            {data.map((q) => (
              <li key={q.id} className="engagement-item">
                <ProductThumb product={q.product} />
                <div className="engagement-body">
                  <p className="engagement-question">{q.question}</p>
                  <p className="engagement-meta">
                    <span className={`engagement-status is-${q.status.toLowerCase()}`}>
                      {questionStatusLabels[q.status]}
                    </span>
                    Preguntaste el {formatDateTime(q.askedAt)}
                  </p>
                  {q.answer && q.status === 'ANSWERED' && (
                    <p className="engagement-answer">
                      <strong>Respuesta de SYSCON:</strong> {q.answer}
                    </p>
                  )}
                  {q.status === 'HIDDEN' && (
                    <p className="engagement-note">
                      Esta pregunta no se publicó en el producto. Si aún necesitas ayuda,{' '}
                      <Link to="/contacto">escríbenos</Link>.
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            title="Aún no hiciste preguntas"
            text="En la página de cada producto puedes preguntar lo que necesites saber antes de comprar."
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
