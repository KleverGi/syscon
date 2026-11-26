import { useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { cleanProduct, validateProduct, type ProductInput } from '../../lib/products';
import { suggestSku } from '../../lib/sku';
import { api } from '../../services/api';
import { ErrorBox } from '../../ui';
import { BoxIcon, CartIcon, CashIcon, TagIcon } from '../icons';
import { ProductShowcase } from '../product/ProductShowcase';

function Field({
  id,
  label,
  error,
  hint,
  className,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className ? `field ${className}` : 'field'}>
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && !error && <small id={`${id}-hint`}>{hint}</small>}
      {error && (
        <small id={`${id}-error`} className="field-error">
          {error}
        </small>
      )}
    </div>
  );
}

export function ProductForm({
  initial,
  editing,
  categories,
  brands,
  existingSkus = [],
  onSaved,
  onCancel,
}: {
  initial: ProductInput;
  editing: boolean;
  categories: string[];
  brands: string[];
  /** Existing SKUs, including inactive products: saving one updates that product. */
  existingSkus?: string[];
  onSaved: (message: string) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<ReturnType<typeof validateProduct>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  const set = (patch: Partial<ProductInput>) => setForm((current) => ({ ...current, ...patch }));
  const describedBy = (id: keyof ProductInput) => (errors[id] ? `product-${id}-error` : undefined);
  const overwrites = !editing && existingSkus.includes(form.sku.trim());

  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [previewFailed, setPreviewFailed] = useState(false);

  const uploadImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploadError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setUploadError('Elige una imagen JPG, PNG o WebP.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setUploadError('La imagen no puede pesar más de 3 MB.');
      return;
    }
    setUploading(true);
    try {
      const { url } = await api.uploadProductImage(file);
      setPreviewFailed(false);
      set({ imageUrl: url });
    } catch (e) {
      setUploadError((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  // What the customer would see with the data typed so far.
  const preview = {
    id: 'vista-previa',
    sku: form.sku.trim(),
    name: form.name.trim(),
    price: Number.isNaN(form.price) ? 0 : form.price,
    stock: Number.isNaN(form.stock) ? 0 : form.stock,
    imageUrl: previewFailed ? null : form.imageUrl?.trim() || null,
    category: form.category?.trim() || null,
    brand: form.brand?.trim() || null,
    active: form.active,
    description: form.description,
    specifications: form.specifications,
  };

  const generateSku = () => set({ sku: suggestSku(form.category, form.name, existingSkus) });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    // A new product saved without a code gets the next one for its category and brand.
    const filled =
      !editing && !form.sku.trim()
        ? { ...form, sku: suggestSku(form.category, form.name, existingSkus) }
        : form;
    if (filled !== form) setForm(filled);
    const product = cleanProduct(filled);
    const found = validateProduct(product);
    setErrors(found);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => {
        const invalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
        invalid?.focus({ preventScroll: true });
        invalid?.scrollIntoView({ block: 'center', behavior: 'instant' });
      });
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.saveProduct(product);
      onSaved(editing || overwrites ? 'Producto actualizado.' : 'Producto guardado.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      ref={formRef}
      className="bo-card bo-product-form"
      onSubmit={submit}
      noValidate
      aria-labelledby="product-form-title"
    >
      <div className="bo-product-edit">
        <header className="bo-product-head">
          <div>
            <p className="bo-product-eyebrow">{editing ? 'Editar producto' : 'Nuevo producto'}</p>
            <h2 id="product-form-title">{editing ? initial.name : 'Datos del producto'}</h2>
          </div>
          <div className="bo-product-badges">
            {editing && <code className="bo-product-code">{initial.sku}</code>}
            {/* Published or not, as a switch beside the title. */}
            <label className={`bo-product-switch${form.active ? ' is-on' : ''}`}>
              <input
                type="checkbox"
                role="switch"
                checked={form.active}
                onChange={(e) => set({ active: e.target.checked })}
              />
              <span aria-hidden="true" />
              {form.active ? 'Publicado en el catálogo' : 'Inactivo (no se ve en la tienda)'}
            </label>
          </div>
        </header>
        {/* The three rules of this form, in one thin strip: code, stock and stock movements. */}
        <ul className="bo-product-rules" aria-label="Cómo funciona">
          <li>
            <TagIcon size={16} />
            <span>
              <strong>Código:</strong> vacío se genera solo.
            </span>
          </li>
          <li>
            <CashIcon size={16} />
            <span>
              <strong>Stock:</strong> baja al confirmar el pago.
            </span>
          </li>
          <li>
            <BoxIcon size={16} />
            <span>
              <strong>Entradas/salidas:</strong> Stock físico o Retiros internos.
            </span>
          </li>
        </ul>
        {error && <ErrorBox message={error} />}
        <div className="bo-product-layout">
          <div className="bo-product-main">
            <div className="bo-product-grid4">
              <Field
                id="product-sku"
                label="Código de producto"
                error={errors.sku}
                hint={editing ? 'No cambia: lo usan pedidos y comprobantes.' : undefined}
              >
                <div className="bo-sku-input">
                  <input
                    id="product-sku"
                    value={form.sku}
                    onChange={(e) => set({ sku: e.target.value.toUpperCase() })}
                    readOnly={editing}
                    placeholder={editing ? undefined : 'Se genera al guardar'}
                    aria-invalid={Boolean(errors.sku)}
                    aria-describedby={
                      describedBy('sku') ??
                      (overwrites ? 'product-sku-exists' : editing ? 'product-sku-hint' : undefined)
                    }
                  />
                  {!editing && (
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={generateSku}
                      title="Genera el código con la categoría y el nombre"
                    >
                      Generar
                    </button>
                  )}
                </div>
                {overwrites && (
                  <small id="product-sku-exists" className="field-warning" role="status">
                    Ya existe un producto con este código: al guardar se reemplazarán sus datos.
                  </small>
                )}
              </Field>
              <Field id="product-name" label="Nombre" error={errors.name} className="is-span3">
                <input
                  id="product-name"
                  value={form.name}
                  onChange={(e) => set({ name: e.target.value })}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={describedBy('name')}
                  required
                />
              </Field>
              <Field id="product-category" label="Categoría" error={errors.category}>
                <input
                  id="product-category"
                  list="product-categories"
                  value={form.category ?? ''}
                  onChange={(e) => set({ category: e.target.value })}
                  aria-invalid={Boolean(errors.category)}
                  aria-describedby={describedBy('category')}
                />
                <datalist id="product-categories">
                  {categories.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </Field>
              <Field id="product-brand" label="Marca" error={errors.brand}>
                <input
                  id="product-brand"
                  list="product-brands"
                  value={form.brand ?? ''}
                  onChange={(e) => set({ brand: e.target.value })}
                  aria-invalid={Boolean(errors.brand)}
                  aria-describedby={describedBy('brand')}
                />
                <datalist id="product-brands">
                  {brands.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </Field>
              <Field id="product-price" label="Precio de venta (con IGV)" error={errors.price}>
                <span className="bo-affix">
                  <span aria-hidden="true">S/</span>
                  <input
                    id="product-price"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={Number.isNaN(form.price) ? '' : form.price}
                    onChange={(e) => set({ price: e.target.valueAsNumber })}
                    aria-invalid={Boolean(errors.price)}
                    aria-describedby={describedBy('price')}
                    required
                  />
                </span>
              </Field>
              <Field
                id="product-stock"
                label="Stock físico (tienda y almacén)"
                error={errors.stock}
              >
                <span className="bo-affix is-suffix">
                  <input
                    id="product-stock"
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={Number.isNaN(form.stock) ? '' : form.stock}
                    onChange={(e) => set({ stock: e.target.valueAsNumber })}
                    aria-invalid={Boolean(errors.stock)}
                    aria-describedby={describedBy('stock')}
                    required
                  />
                  <span aria-hidden="true">unid.</span>
                </span>
              </Field>
            </div>
            <div className="bo-product-texts">
              {(['description', 'specifications'] as const).map((field) => (
                <Field
                  key={field}
                  id={`product-${field}`}
                  label={
                    field === 'description'
                      ? 'Descripción (se ve bajo el nombre)'
                      : 'Características técnicas (una por línea)'
                  }
                  error={errors[field]}
                >
                  <textarea
                    id={`product-${field}`}
                    value={form[field] ?? ''}
                    onChange={(e) => set({ [field]: e.target.value })}
                    rows={4}
                    maxLength={5000}
                    aria-invalid={Boolean(errors[field])}
                    aria-describedby={describedBy(field)}
                  />
                </Field>
              ))}
            </div>
          </div>

          <aside className="bo-product-side" aria-label="Imagen y guardado">
            <span className="bo-image-preview" aria-live="polite">
              {uploading ? (
                <small>Subiendo…</small>
              ) : form.imageUrl && !previewFailed ? (
                <img
                  src={form.imageUrl}
                  alt={`Imagen de ${form.name || 'el producto'}`}
                  onError={() => setPreviewFailed(true)}
                />
              ) : (
                <small>{form.imageUrl ? 'No se pudo mostrar la imagen' : 'Sin imagen'}</small>
              )}
            </span>
            <div className="bo-product-image-actions">
              <label className={`button button-secondary${uploading ? ' is-disabled' : ''}`}>
                {form.imageUrl ? 'Cambiar imagen' : 'Subir imagen'}
                <input
                  type="file"
                  className="visually-hidden"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={uploadImage}
                  disabled={uploading}
                />
              </label>
              {form.imageUrl && !uploading && (
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    set({ imageUrl: '' });
                    setPreviewFailed(false);
                  }}
                >
                  Quitar
                </button>
              )}
            </div>
            <small className="bo-product-note">JPG, PNG o WebP hasta 3 MB.</small>
            {uploadError && (
              <small className="field-error" role="alert">
                {uploadError}
              </small>
            )}
            <Field id="product-image" label="O pega la URL de una imagen" error={errors.imageUrl}>
              <input
                id="product-image"
                type="url"
                value={form.imageUrl ?? ''}
                onChange={(e) => {
                  setPreviewFailed(false);
                  set({ imageUrl: e.target.value });
                }}
                aria-invalid={Boolean(errors.imageUrl)}
                aria-describedby={describedBy('imageUrl')}
              />
            </Field>
            <div className="bo-product-save">
              <button type="submit" className="button button-primary" disabled={busy || uploading}>
                {busy
                  ? 'Guardando…'
                  : overwrites
                    ? 'Actualizar producto existente'
                    : 'Guardar producto'}
              </button>
              <button type="button" className="button button-secondary" onClick={onCancel}>
                Cancelar
              </button>
            </div>
          </aside>
        </div>
      </div>

      <section className="showcase-preview" aria-labelledby="product-preview-title">
        <div className="showcase-preview-head">
          <h3 id="product-preview-title">Vista previa: así lo verá el cliente</h3>
          <p>Se actualiza mientras escribes. Los botones funcionan solo en la tienda.</p>
        </div>
        {!form.active && (
          <p className="showcase-preview-off">
            Inactivo: el cliente no verá este producto hasta que lo publiques.
          </p>
        )}
        <ProductShowcase
          product={preview}
          headingLevel={2}
          buy={
            <>
              <button type="button" className="flow-button" disabled>
                Comprar ahora
              </button>
              <button type="button" className="flow-button is-soft" disabled>
                <CartIcon /> Agregar al carrito
              </button>
            </>
          }
        />
      </section>
    </form>
  );
}
