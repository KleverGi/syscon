import { classificationSteps } from '../../lib/productGuide';
import { categoryCodes } from '../../lib/sku';

/** How to classify products and build their product code, with the code of every category. */
export function ClassificationGuide() {
  return (
    <details className="bo-card bo-guide">
      <summary>
        <h2>Guía para clasificar y codificar productos</h2>
        <span className="muted">Pasos y código de cada categoría</span>
      </summary>
      <ol className="bo-guide-steps">
        {classificationSteps.map(([step, text]) => (
          <li key={step}>
            <strong>{step}</strong>
            <span>{text}</span>
          </li>
        ))}
      </ol>
      <p className="notice">
        Código de producto = <code>CATEGORÍA</code>-<code>PRODUCTO</code>-<code>NÚMERO</code>.
        Ejemplo: <code>CAM-FHI-001</code> = Cámaras IP · <strong>F</strong>ull <strong>H</strong>D
        para <strong>i</strong>nteriores · primera.
      </p>
      <div className="table-wrap">
        <table className="data-table">
          <caption className="visually-hidden">Código de cada categoría</caption>
          <thead>
            <tr>
              <th scope="col">Categoría</th>
              <th scope="col">Código</th>
              <th scope="col">Qué incluye</th>
            </tr>
          </thead>
          <tbody>
            {categoryCodes.map((item) => (
              <tr key={item.code}>
                <td>{item.name}</td>
                <td>
                  <code>{item.code}</code>
                </td>
                <td>
                  <small>{item.includes}</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
