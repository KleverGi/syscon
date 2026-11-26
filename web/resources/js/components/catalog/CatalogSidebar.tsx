import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import filterIcon from '../../../images/catalog/filter.svg';
import {
  catalogParams,
  normalize,
  type CatalogFilters,
  type CatalogGroup,
} from '../../lib/catalog';
import { ArrowRightIcon, CloseIcon, HeadsetIcon, SearchIcon } from '../icons';
import '../../../css/products.css';
import { useAccountPath } from '../../hooks/useAccountPath';

type Change = (changes: Record<string, string>, replace?: boolean) => void;

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="side-block" open>
      <summary>{title}</summary>
      {children}
    </details>
  );
}

function Option({
  label,
  checked,
  onChange,
  strong,
}: {
  label: ReactNode;
  checked: boolean;
  onChange: () => void;
  strong?: boolean;
}) {
  return (
    <label className={`side-option${checked ? ' is-checked' : ''}${strong ? ' is-strong' : ''}`}>
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span>{label}</span>
    </label>
  );
}

/**
 * Filter panel of Figma "Client / Productos": categories, brands with their own search and
 * availability, plus the corporate desk banner.
 * On small screens it is a full-screen panel that `open` shows and `onClose` hides.
 */
export function CatalogSidebar({
  filters,
  categories,
  brands,
  results,
  open,
  onChange,
  onClear,
  onClose,
}: {
  filters: CatalogFilters;
  categories: CatalogGroup[];
  brands: CatalogGroup[];
  results: number;
  open: boolean;
  onChange: Change;
  onClear: () => void;
  onClose: () => void;
}) {
  const [brandQuery, setBrandQuery] = useState('');
  const accountPath = useAccountPath();
  const shownBrands = brands.filter((brand) =>
    normalize(brand.name).includes(normalize(brandQuery)),
  );

  const panel = (
    <aside
      id="catalog-filters"
      className={`catalog-side${open ? ' is-open' : ''}`}
      aria-label="Filtros del catálogo"
    >
      <div className="side-card">
        <div className="side-head">
          <h2>
            <img src={filterIcon} alt="" /> Filtros
          </h2>
          <button type="button" onClick={onClear}>
            Limpiar filtros
          </button>
          <button
            type="button"
            className="side-close"
            onClick={onClose}
            aria-label="Cerrar filtros"
          >
            <CloseIcon />
          </button>
        </div>
        <Block title="Categorías">
          <Option
            label="Todos"
            checked={!filters.category}
            strong
            onChange={() => onChange({ [catalogParams.category]: '' })}
          />
          {categories.map((category) => (
            <Option
              key={category.name}
              label={category.name}
              checked={filters.category === category.name}
              onChange={() =>
                onChange({
                  [catalogParams.category]: filters.category === category.name ? '' : category.name,
                })
              }
            />
          ))}
        </Block>
        {(brands.length > 0 || filters.brand) && (
          <Block title="Marca">
            <label className="side-search">
              <SearchIcon size={14} />
              <span className="visually-hidden">Buscar marca</span>
              <input
                type="search"
                placeholder="Buscar marca..."
                value={brandQuery}
                onChange={(event) => setBrandQuery(event.target.value)}
              />
            </label>
            <div className="side-scroll">
              {shownBrands.map((brand) => (
                <Option
                  key={brand.name}
                  label={brand.name}
                  checked={filters.brand === brand.name}
                  onChange={() =>
                    onChange({
                      [catalogParams.brand]: filters.brand === brand.name ? '' : brand.name,
                    })
                  }
                />
              ))}
            </div>
          </Block>
        )}
      </div>
      <div className="side-desk">
        <p>
          <HeadsetIcon size={14} /> MESA CORPORATIVA
        </p>
        <h2>¿Compras por volumen?</h2>
        <span>Consulta disponibilidad y condiciones para las compras de tu empresa.</span>
        <Link to={accountPath('/contacto')}>
          Cotizar con Asesor <ArrowRightIcon size={14} />
        </Link>
      </div>
      <div className="side-apply">
        <button type="button" onClick={onClose}>
          {results ? 'Ver resultados' : 'Sin resultados'}
        </button>
      </div>
    </aside>
  );
  return open ? createPortal(panel, document.body) : panel;
}
