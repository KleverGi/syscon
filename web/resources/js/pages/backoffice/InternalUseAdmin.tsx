import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { PageHeader } from '../../components/backoffice/PageHeader';
import { ProductImage } from '../../components/ProductImage';
import { Pagination } from '../../components/shared/Pagination';
import { QuantityStepper } from '../../components/shared/QuantityStepper';
import { matchesQuery } from '../../lib/catalog';
import { formatDateTime } from '../../lib/orders';
import { api } from '../../services/api';
import { money } from '../../state';
import type { AdminProduct } from '../../types';
import { useData, ErrorBox, Loading, Empty } from '../../ui';
import '../../../css/internal-use.css';

const PER_PAGE = 20;
/** The withdrawal list survives a reload or a visit to another section of the panel. */
const LIST_KEY = 'syscon.internal-use.list';

type Line = { productId: string; quantity: number; unpublish?: boolean };

/** Category of the supplies created here: they are never published in the store. */
const SUPPLIES = 'Útiles internos';
/** Common supplies, one click to fill the name. */
const SUGGESTED = [
  'Cinta aislante',
  'Cinta de embalaje',
  'Cinta doble contacto',
  'Cintillos (precintos)',
  'Papel bond A4',
  'Tornillos y tarugos',
  'Canaleta',
  'Etiquetas adhesivas',
];
const isSupply = (product: AdminProduct) => product.category === SUPPLIES;

/** Supplies and other things for internal use that are not sold: created right here. */
function SupplyForm({ onSaved }: { onSaved: (product: AdminProduct, text: string) => void }) {
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim().length < 2) return setError('Escribe el nombre del útil o producto.');
    setBusy(true);
    setError('');
    try {
      const product = await api.createInternalSupply({ name: name.trim(), quantity });
      onSaved(product, `${product.name}: ahora hay ${product.stock} en el inventario interno.`);
      setName('');
      setQuantity(1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="bo-card iu-supply" onSubmit={(event) => void save(event)} noValidate>
      <div>
        <h2>Útiles y otros productos</h2>
        <p className="muted">
          Cintas, papel, tornillos… Se guardan en la categoría “{SUPPLIES}”: no se ven en la tienda
          ni se venden, solo se retiran. Si el nombre ya existe, se suma a su stock.
        </p>
      </div>
      <div className="iu-suggested" role="group" aria-label="Útiles comunes">
        {SUGGESTED.map((item) => (
          <button key={item} type="button" onClick={() => setName(item)}>
            {item}
          </button>
        ))}
      </div>
      <div className="iu-supply-row">
        <label className="field">
          Nombre
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={120}
            placeholder="Ej.: Cinta aislante 3M"
          />
        </label>
        <label className="field">
          Cantidad
          <QuantityStepper
            label="Cantidad a agregar"
            value={quantity}
            max={100000}
            onChange={setQuantity}
          />
        </label>
        <button type="submit" className="button button-secondary" disabled={busy}>
          {busy ? 'Agregando…' : 'Agregar al inventario'}
        </button>
      </div>
      {error && <ErrorBox message={error} />}
    </form>
  );
}

function readList(): Line[] {
  try {
    const value = JSON.parse(sessionStorage.getItem(LIST_KEY) ?? '[]');
    return Array.isArray(value)
      ? value.filter((line) => line?.productId && Number.isInteger(line.quantity))
      : [];
  } catch {
    return [];
  }
}

/** Every product, to pick what is taken for internal use. */
function ProductPicker({
  products,
  inList,
  onAdd,
}: {
  products: AdminProduct[];
  inList: Map<string, number>;
  onAdd: (product: AdminProduct, quantity: number) => void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const categories = useMemo(
    () => [...new Set(products.map((p) => p.category).filter(Boolean) as string[])].sort(),
    [products],
  );
  const shown = products
    .filter((p) => matchesQuery(p, query) && (!category || p.category === category))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));

  return (
    <section className="bo-card iu-picker" aria-labelledby="iu-picker-title">
      <div className="iu-picker-head">
        <h2 id="iu-picker-title">Productos</h2>
        <p className="muted">Elige la cantidad y agrégalos a la lista de retiro.</p>
      </div>
      <div className="iu-filters">
        <label className="field">
          Buscar
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Nombre, código, marca o categoría"
          />
        </label>
        <label className="field">
          Categoría
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">Todas</option>
            {categories.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {shown.length ? (
        <ul className="iu-products">
          {shown.map((product) => {
            const taken = inList.get(product.id) ?? 0;
            const left = Math.max(0, product.stock - taken);
            const amount = Math.min(amounts[product.id] ?? 1, Math.max(1, left));
            return (
              <li key={product.id} className={product.stock < 1 ? 'is-out' : undefined}>
                <span className="iu-thumb">
                  <ProductImage product={product} badge={false} />
                </span>
                <span className="iu-name">
                  <strong>
                    {product.name}
                    {isSupply(product) && <em className="iu-tag">Útil interno</em>}
                  </strong>
                  <small>
                    {product.sku}
                    {product.category && ` · ${product.category}`}
                    {!product.active && !isSupply(product) && ' · No publicado'}
                  </small>
                </span>
                <span className={`iu-stock${left < 1 ? ' is-out' : ''}`}>
                  <strong>{left}</strong> disp.
                  {taken > 0 && <small>{taken} en la lista</small>}
                </span>
                {left > 0 ? (
                  <span className="iu-add">
                    <QuantityStepper
                      label={`Cantidad de ${product.name}`}
                      value={amount}
                      max={left}
                      onChange={(value) =>
                        setAmounts((current) => ({ ...current, [product.id]: value }))
                      }
                    />
                    <button
                      type="button"
                      className="button button-primary"
                      onClick={() => {
                        onAdd(product, amount);
                        setAmounts((current) => ({ ...current, [product.id]: 1 }));
                      }}
                    >
                      Agregar
                      <span className="visually-hidden"> {product.name} al retiro</span>
                    </button>
                  </span>
                ) : (
                  <span className="iu-add muted">
                    {product.stock < 1 ? 'Sin stock' : 'Todo en la lista'}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty title="Sin productos" text="No hay productos con esa búsqueda." />
      )}
    </section>
  );
}

/** What will be withdrawn: the running count, editable, and one reason for all of it. */
function WithdrawalList({
  lines,
  products,
  onQuantity,
  onUnpublish,
  onRemove,
  onClear,
  onSaved,
}: {
  lines: Line[];
  products: Map<string, AdminProduct>;
  onQuantity: (productId: string, quantity: number) => void;
  onUnpublish: (productId: string, unpublish: boolean) => void;
  onRemove: (productId: string) => void;
  onClear: () => void;
  onSaved: (message: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rows = lines
    .map((line) => ({ ...line, product: products.get(line.productId) }))
    .filter((row): row is Line & { product: AdminProduct } => Boolean(row.product));
  const units = rows.reduce((sum, row) => sum + row.quantity, 0);
  const tooMany = rows.find((row) => row.quantity > row.product.stock);
  const unpublishing = rows.filter((row) => row.unpublish && row.product.active).length;

  const check = () => {
    if (!rows.length) return setError('Agrega al menos un producto.');
    if (tooMany)
      return setError(`${tooMany.product.name}: solo hay ${tooMany.product.stock} disponibles.`);
    if (reason.trim().length < 3) return setError('Indica el motivo del retiro.');
    setError('');
    setConfirming(true);
  };
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const done = await api.createInternalUses({
        reason: reason.trim(),
        items: rows.map((row) => ({
          productId: row.productId,
          quantity: row.quantity,
          unpublish: Boolean(row.unpublish && row.product.active),
        })),
      });
      setReason('');
      setConfirming(false);
      onSaved(
        `Retiro registrado: ${done.items.length} ${done.items.length === 1 ? 'producto' : 'productos'}, ${units} ${units === 1 ? 'unidad' : 'unidades'}. Ya no están disponibles para la venta.`,
      );
    } catch (e) {
      setError((e as Error).message);
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="bo-card iu-list" aria-labelledby="iu-list-title">
      <div className="iu-list-head">
        <h2 id="iu-list-title">Lista de retiro</h2>
        {rows.length > 0 && (
          <button type="button" className="link-button" onClick={onClear}>
            Vaciar
          </button>
        )}
      </div>
      {rows.length ? (
        <>
          <ul className="iu-lines">
            {rows.map((row) => (
              <li key={row.productId}>
                <span className="iu-name">
                  <strong>{row.product.name}</strong>
                  <small>
                    {row.product.sku} · {row.product.stock} disp.
                  </small>
                </span>
                <QuantityStepper
                  label={`Cantidad a retirar de ${row.product.name}`}
                  value={row.quantity}
                  max={Math.max(1, row.product.stock)}
                  onChange={(value) => {
                    setConfirming(false);
                    onQuantity(row.productId, value);
                  }}
                />
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setConfirming(false);
                    onRemove(row.productId);
                  }}
                >
                  Quitar<span className="visually-hidden"> {row.product.name}</span>
                </button>
                {row.product.active && (
                  <label className="iu-unpublish">
                    <input
                      type="checkbox"
                      checked={Boolean(row.unpublish)}
                      onChange={(event) => {
                        setConfirming(false);
                        onUnpublish(row.productId, event.target.checked);
                      }}
                    />
                    Sacar del catálogo (deja de verse en la tienda)
                  </label>
                )}
              </li>
            ))}
          </ul>
          <dl className="iu-totals">
            <div>
              <dt>Productos</dt>
              <dd>{rows.length}</dd>
            </div>
            <div>
              <dt>Unidades</dt>
              <dd>{units}</dd>
            </div>
          </dl>
          <label className="field">
            Motivo del retiro
            <input
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                setConfirming(false);
              }}
              maxLength={255}
              placeholder="Ej.: equipos para la oficina, repuestos del taller"
            />
          </label>
          {error && <ErrorBox message={error} />}
          {confirming ? (
            <div className="bo-confirm" role="alertdialog" aria-label="Confirmar retiro">
              <span>
                Vas a retirar <strong>{units}</strong> {units === 1 ? 'unidad' : 'unidades'} de{' '}
                <strong>{rows.length}</strong> {rows.length === 1 ? 'producto' : 'productos'}. Salen
                del stock y no se pueden vender ni facturar.
                {unpublishing > 0 &&
                  ` ${unpublishing} ${unpublishing === 1 ? 'producto deja' : 'productos dejan'} de verse en la tienda.`}{' '}
                No se deshace desde aquí.
              </span>
              <span className="bo-inline-confirm">
                <button
                  type="button"
                  className="button button-danger"
                  disabled={busy}
                  onClick={() => void save()}
                >
                  {busy ? 'Registrando…' : 'Confirmar retiro'}
                </button>
                <button type="button" className="link-button" onClick={() => setConfirming(false)}>
                  Cancelar
                </button>
              </span>
            </div>
          ) : (
            <button type="button" className="button button-primary iu-submit" onClick={check}>
              Retirar {units} {units === 1 ? 'unidad' : 'unidades'}
            </button>
          )}
        </>
      ) : (
        <p className="muted iu-empty">
          Todavía no hay productos. Elige en la lista de la izquierda lo que se toma para uso de la
          empresa.
        </p>
      )}
    </aside>
  );
}

export function InternalUseAdmin() {
  const products = useData(api.adminProducts);
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useData(() => api.internalUses(page), [page]);
  const [lines, setLines] = useState<Line[]>(readList);
  const [message, setMessage] = useState('');
  useEffect(() => {
    sessionStorage.setItem(LIST_KEY, JSON.stringify(lines));
  }, [lines]);

  const byId = useMemo(
    () => new Map((products.data ?? []).map((product) => [product.id, product])),
    [products.data],
  );
  const inList = new Map(lines.map((line) => [line.productId, line.quantity]));
  const add = (product: AdminProduct, quantity: number) => {
    setMessage('');
    setLines((current) => {
      const found = current.find((line) => line.productId === product.id);
      return found
        ? current.map((line) =>
            line.productId === product.id
              ? { ...line, quantity: Math.min(product.stock, line.quantity + quantity) }
              : line,
          )
        : [...current, { productId: product.id, quantity }];
    });
  };

  return (
    <>
      <PageHeader
        title="Retiros para uso interno"
        description="Productos del inventario y útiles (cintas, papel…) que se toman para uso de la empresa. Salen del stock y no se venden."
      />
      {message && (
        <p className="notice success" role="status">
          {message}
        </p>
      )}
      {products.loading ? (
        <Loading />
      ) : products.error ? (
        <ErrorBox message={products.error} retry={products.reload} />
      ) : (
        <div className="iu-layout">
          <div className="iu-left">
            <SupplyForm
              onSaved={(_product, text) => {
                setMessage(text);
                products.reload();
              }}
            />
            <ProductPicker products={products.data ?? []} inList={inList} onAdd={add} />
          </div>
          <WithdrawalList
            lines={lines}
            products={byId}
            onQuantity={(productId, quantity) =>
              setLines((current) =>
                current.map((line) =>
                  line.productId === productId ? { ...line, quantity } : line,
                ),
              )
            }
            onUnpublish={(productId, unpublish) =>
              setLines((current) =>
                current.map((line) =>
                  line.productId === productId ? { ...line, unpublish } : line,
                ),
              )
            }
            onRemove={(productId) =>
              setLines((current) => current.filter((line) => line.productId !== productId))
            }
            onClear={() => setLines([])}
            onSaved={(text) => {
              setLines([]);
              setMessage(text);
              products.reload();
              if (page === 1) reload();
              else setPage(1);
            }}
          />
        </div>
      )}
      <section className="bo-card" aria-labelledby="internal-list-title">
        <h2 id="internal-list-title">Retiros registrados</h2>
        {loading ? (
          <Loading />
        ) : error ? (
          <ErrorBox message={error} retry={reload} />
        ) : data?.items.length ? (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Fecha</th>
                    <th scope="col">Producto</th>
                    <th scope="col" className="num">
                      Cantidad
                    </th>
                    <th scope="col" className="num">
                      Valor a costo
                    </th>
                    <th scope="col">Motivo</th>
                    <th scope="col">Registró</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((use) => (
                    <tr key={use.id}>
                      <td>{formatDateTime(use.createdAt)}</td>
                      <td>
                        <strong>{use.name}</strong>
                        <small>{use.sku}</small>
                      </td>
                      <td className="num">{use.quantity}</td>
                      <td className="num">
                        {use.costValue === null ? '—' : money(Number(use.costValue))}
                      </td>
                      <td>{use.reason}</td>
                      <td>{use.createdBy ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pages={Math.ceil(data.total / PER_PAGE)} onChange={setPage} />
          </>
        ) : (
          <Empty title="Sin retiros" text="Los retiros para uso interno aparecerán aquí." />
        )}
      </section>
    </>
  );
}
