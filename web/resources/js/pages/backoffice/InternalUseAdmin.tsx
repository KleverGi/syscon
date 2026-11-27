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

type Line = { productId: string; quantity: number };
type Row = Line & { product: AdminProduct };
type Kind = 'catalog' | 'other';

/** Category of the "other products" created here: they are never published in the store. */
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
const isOther = (product: AdminProduct) => product.category === SUPPLIES;
const kindOf = (product: AdminProduct): Kind => (isOther(product) ? 'other' : 'catalog');
const kindTitles: Record<Kind, string> = {
  catalog: 'Productos del catálogo',
  other: 'Otros productos',
};
const units = (rows: { quantity: number }[]) => rows.reduce((sum, row) => sum + row.quantity, 0);
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
/** Taking every unit takes a catalog product out of the store too (the platform does the same). */
const takesAll = (row: Row) => row.quantity >= row.product.stock;
const leavesCatalog = (row: Row) => row.product.active && !isOther(row.product) && takesAll(row);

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

/** Other products for internal use that are not sold (tape, paper…): created right here. */
function OtherProductForm({ onSaved }: { onSaved: (text: string) => void }) {
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim().length < 2) return setError('Escribe el nombre del producto.');
    setBusy(true);
    setError('');
    try {
      const product = await api.createInternalSupply({ name: name.trim(), quantity });
      onSaved(`${product.name}: ahora hay ${product.stock} en otros productos.`);
      setName('');
      setQuantity(1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="iu-supply" onSubmit={(event) => void save(event)} noValidate>
      <p className="muted">
        Registra útiles y otros productos de uso interno (cintas, papel, tornillos…). No se ven en
        la tienda ni se venden; solo se retiran. Si el nombre ya existe, se suma a su cantidad.
      </p>
      <div className="iu-suggested" role="group" aria-label="Productos comunes">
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
            label="Cantidad a registrar"
            value={quantity}
            max={100000}
            onChange={setQuantity}
          />
        </label>
        <button type="submit" className="button button-secondary" disabled={busy}>
          {busy ? 'Registrando…' : 'Registrar producto'}
        </button>
      </div>
      {error && <ErrorBox message={error} />}
    </form>
  );
}

/** The two lists to choose from: catalog products and other products. */
function ProductPicker({
  products,
  inList,
  onAdd,
  onOtherSaved,
}: {
  products: AdminProduct[];
  inList: Map<string, number>;
  onAdd: (product: AdminProduct, quantity: number) => void;
  onOtherSaved: (text: string) => void;
}) {
  const [kind, setKind] = useState<Kind>('catalog');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const ofKind = products.filter((product) => kindOf(product) === kind);
  const categories = useMemo(
    () =>
      [
        ...new Set(
          products
            .filter((product) => !isOther(product))
            .map((product) => product.category)
            .filter(Boolean) as string[],
        ),
      ].sort(),
    [products],
  );
  const shown = ofKind
    .filter(
      (product) =>
        matchesQuery(product, query) &&
        (kind === 'other' || !category || product.category === category),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const count = (value: Kind) => products.filter((product) => kindOf(product) === value).length;

  return (
    <section className="bo-card iu-picker" aria-labelledby="iu-picker-title">
      <h2 id="iu-picker-title" className="visually-hidden">
        Elegir productos
      </h2>
      <div className="iu-tabs" role="tablist" aria-label="Tipo de producto">
        {(['catalog', 'other'] as Kind[]).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={kind === value}
            className={kind === value ? 'is-active' : undefined}
            onClick={() => {
              setKind(value);
              setQuery('');
              setCategory('');
            }}
          >
            {kindTitles[value]} <span>{count(value)}</span>
          </button>
        ))}
      </div>
      {kind === 'other' && <OtherProductForm onSaved={onOtherSaved} />}
      <div className={`iu-filters${kind === 'other' ? ' is-single' : ''}`}>
        <label className="field">
          Buscar
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={kind === 'catalog' ? 'Nombre, código, marca o categoría' : 'Nombre'}
          />
        </label>
        {kind === 'catalog' && (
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
        )}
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
                  <strong>{product.name}</strong>
                  <small>
                    {product.sku}
                    {kind === 'catalog' && product.category && ` · ${product.category}`}
                    {kind === 'catalog' && !product.active && ' · No publicado'}
                  </small>
                </span>
                <span className={`iu-stock${left < 1 ? ' is-out' : ''}`}>
                  <strong>{left}</strong> disp.
                  {taken > 0 && <small>{taken} en el retiro</small>}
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
                      Incluir en el retiro
                      <span className="visually-hidden"> {product.name}</span>
                    </button>
                  </span>
                ) : (
                  <span className="iu-add muted">
                    {product.stock < 1 ? 'Sin stock' : 'Todo está en el retiro'}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty
          title={kind === 'catalog' ? 'Sin productos' : 'Sin otros productos'}
          text={
            kind === 'catalog'
              ? 'No hay productos del catálogo con esa búsqueda.'
              : 'Registra arriba los útiles y otros productos de uso interno.'
          }
        />
      )}
    </section>
  );
}

/** One group (catalog or other products) of the withdrawal list. */
function LineGroup({
  kind,
  rows,
  onQuantity,
  onRemove,
}: {
  kind: Kind;
  rows: Row[];
  onQuantity: (productId: string, quantity: number) => void;
  onRemove: (productId: string) => void;
}) {
  if (!rows.length) return null;
  return (
    <section className="iu-group" aria-label={kindTitles[kind]}>
      <h3>
        {kindTitles[kind]}
        <span>{plural(units(rows), 'unidad', 'unidades')}</span>
      </h3>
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
              onChange={(value) => onQuantity(row.productId, value)}
            />
            <button type="button" className="link-button" onClick={() => onRemove(row.productId)}>
              Quitar<span className="visually-hidden"> {row.product.name}</span>
            </button>
            {leavesCatalog(row) && (
              <small className="iu-unpublish">
                Se retiran todas sus unidades: sale del catálogo
              </small>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The review shown before withdrawing: the whole list, classified, to confirm. */
function Review({
  groups,
  reason,
  busy,
  onConfirm,
  onBack,
}: {
  groups: [Kind, Row[]][];
  reason: string;
  busy: boolean;
  onConfirm: () => void;
  onBack: () => void;
}) {
  const all = groups.flatMap(([, rows]) => rows);
  const leaving = all.filter(leavesCatalog);
  return (
    <div className="iu-review" role="alertdialog" aria-labelledby="iu-review-title">
      <h3 id="iu-review-title">Revisa el retiro antes de confirmar</h3>
      {groups.map(([kind, rows]) =>
        rows.length ? (
          <div key={kind} className="iu-review-group">
            <h4>
              {kindTitles[kind]} <span>{plural(units(rows), 'unidad', 'unidades')}</span>
            </h4>
            <ul>
              {rows.map((row) => (
                <li key={row.productId}>
                  <span>
                    {row.product.name}
                    {leavesCatalog(row) && <em>sale del catálogo</em>}
                  </span>
                  <strong>× {row.quantity}</strong>
                </li>
              ))}
            </ul>
          </div>
        ) : null,
      )}
      <p className="iu-review-reason">
        <span>Motivo</span> {reason || 'Sin motivo indicado'}
      </p>
      <p className="iu-review-note">
        Se retiran {plural(units(all), 'unidad', 'unidades')} de{' '}
        {plural(all.length, 'producto', 'productos')}: salen del stock y no se pueden vender ni
        facturar.
        {leaving.length > 0 &&
          ` ${plural(leaving.length, 'producto deja', 'productos dejan')} de verse en la tienda.`}{' '}
        No se deshace desde aquí.
      </p>
      <div className="iu-review-actions">
        <button type="button" className="button button-danger" disabled={busy} onClick={onConfirm}>
          {busy ? 'Registrando…' : 'Confirmar retiro'}
        </button>
        <button type="button" className="button button-secondary" disabled={busy} onClick={onBack}>
          Volver a la lista
        </button>
      </div>
    </div>
  );
}

/** What will be withdrawn, classified into catalog and other products, with one reason. */
function WithdrawalList({
  lines,
  products,
  onQuantity,
  onRemove,
  onClear,
  onSaved,
}: {
  lines: Line[];
  products: Map<string, AdminProduct>;
  onQuantity: (productId: string, quantity: number) => void;
  onRemove: (productId: string) => void;
  onClear: () => void;
  onSaved: (message: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rows = lines
    .map((line) => ({ ...line, product: products.get(line.productId) }))
    .filter((row): row is Row => Boolean(row.product));
  const groups: [Kind, Row[]][] = [
    ['catalog', rows.filter((row) => !isOther(row.product))],
    ['other', rows.filter((row) => isOther(row.product))],
  ];
  const tooMany = rows.find((row) => row.quantity > row.product.stock);

  const review = () => {
    if (!rows.length) return setError('Incluye al menos un producto.');
    if (tooMany)
      return setError(`${tooMany.product.name}: solo hay ${tooMany.product.stock} disponibles.`);
    setError('');
    setReviewing(true);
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
        })),
      });
      setReason('');
      setReviewing(false);
      onSaved(
        `Retiro registrado: ${plural(done.items.length, 'producto', 'productos')}, ${plural(units(rows), 'unidad', 'unidades')}. Ya no están disponibles para la venta.`,
      );
    } catch (e) {
      setError((e as Error).message);
      setReviewing(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="bo-card iu-list" aria-labelledby="iu-list-title">
      <div className="iu-list-head">
        <h2 id="iu-list-title">Lista de retiro</h2>
        {rows.length > 0 && !reviewing && (
          <button type="button" className="link-button" onClick={onClear}>
            Vaciar
          </button>
        )}
      </div>
      {!rows.length ? (
        <p className="muted iu-empty">
          Todavía no hay productos. Elige en la lista de la izquierda lo que se toma para uso de la
          empresa: productos del catálogo u otros productos.
        </p>
      ) : reviewing ? (
        <Review
          groups={groups}
          reason={reason.trim()}
          busy={busy}
          onConfirm={() => void save()}
          onBack={() => setReviewing(false)}
        />
      ) : (
        <>
          {groups.map(([kind, groupRows]) => (
            <LineGroup
              key={kind}
              kind={kind}
              rows={groupRows}
              onQuantity={(id, quantity) => {
                setReviewing(false);
                onQuantity(id, quantity);
              }}
              onRemove={(id) => {
                setReviewing(false);
                onRemove(id);
              }}
            />
          ))}
          <dl className="iu-totals">
            <div>
              <dt>Productos</dt>
              <dd>{rows.length}</dd>
            </div>
            <div>
              <dt>Unidades</dt>
              <dd>{units(rows)}</dd>
            </div>
          </dl>
          <label className="field">
            <span>
              Motivo del retiro <small>(opcional)</small>
            </span>
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={255}
              placeholder="Ej.: equipos para la oficina, materiales del taller"
            />
          </label>
          <button type="button" className="button button-primary iu-submit" onClick={review}>
            Revisar y retirar
          </button>
        </>
      )}
      {error && <ErrorBox message={error} />}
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
  const change = (productId: string, patch: Partial<Line>) =>
    setLines((current) =>
      current.map((line) => (line.productId === productId ? { ...line, ...patch } : line)),
    );

  return (
    <>
      <PageHeader
        title="Retiros para uso interno"
        description="Productos del catálogo y otros productos (cintas, papel…) que se toman para uso de la empresa. Salen del stock y no se venden ni se facturan."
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
          <ProductPicker
            products={products.data ?? []}
            inList={inList}
            onAdd={add}
            onOtherSaved={(text) => {
              setMessage(text);
              products.reload();
            }}
          />
          <WithdrawalList
            lines={lines}
            products={byId}
            onQuantity={(productId, quantity) => change(productId, { quantity })}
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
