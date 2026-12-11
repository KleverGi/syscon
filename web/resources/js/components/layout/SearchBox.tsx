import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import searchIcon from '../../../images/header/search.svg';
import { catalogSearchQuery } from '../../lib/catalog';
import { searchSuggestions, suggestionParts } from '../../lib/searchSuggestions';
import { api } from '../../services/api';
import type { Product } from '../../types';

/** The catalog is read once per visit, the first time the customer uses the search box. */
let catalog: Promise<Product[]> | null = null;
const loadCatalog = () => {
  catalog ??= api.storeProducts().catch(() => {
    catalog = null;
    return [];
  });
  return catalog;
};

/**
 * The header search with suggestions while typing: arrows move through them, Enter searches the
 * highlighted one (or what was typed) and Escape closes the list.
 */
export function SearchBox() {
  const navigate = useNavigate();
  const location = useLocation();
  const listId = useId();
  const [query, setQuery] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setOpen(false);
    // The box shows the search only on the results page; anywhere else (the home page, a
    // product...) it starts empty again.
    setQuery(
      location.pathname === '/catalogo'
        ? (new URLSearchParams(location.search).get('q') ?? '')
        : '',
    );
  }, [location.pathname, location.search]);

  const suggestions = open ? searchSuggestions(products, query) : [];
  const shown = suggestions.length > 0;

  const prepare = () => {
    void loadCatalog().then(setProducts);
  };
  const go = (text: string) => {
    setQuery(text);
    setOpen(false);
    setActive(-1);
    inputRef.current?.blur();
    navigate({
      pathname: '/catalogo',
      search: catalogSearchQuery(location.pathname === '/catalogo' ? location.search : '', text),
    });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    go(active >= 0 && suggestions[active] ? suggestions[active] : query);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setOpen(false);
      setActive(-1);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (!open) {
      setOpen(true);
      return;
    }
    if (!shown) return;
    const step = event.key === 'ArrowDown' ? 1 : -1;
    // -1 is the text box itself: past the last suggestion it returns to what was typed.
    setActive((current) => {
      const next = current + step;
      return next < -1 ? suggestions.length - 1 : next >= suggestions.length ? -1 : next;
    });
  };

  return (
    <form className="store-search" role="search" onSubmit={submit}>
      <label className="visually-hidden" htmlFor="store-search-input">
        Buscar productos
      </label>
      <input
        ref={inputRef}
        id="store-search-input"
        type="search"
        placeholder="Buscar productos, marcas y más…"
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={listId}
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        value={query}
        onFocus={prepare}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(-1);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
      />
      <button type="submit" aria-label="Buscar" title="Buscar">
        <img src={searchIcon} alt="" />
      </button>
      {shown && (
        <ul className="search-suggestions" id={listId} role="listbox" aria-label="Sugerencias">
          {suggestions.map((text, index) => (
            <li
              key={text}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              className={index === active ? 'is-active' : undefined}
              // mousedown, not click: the text box would lose focus first and close the list.
              onMouseDown={(event) => {
                event.preventDefault();
                go(text);
              }}
              onMouseEnter={() => setActive(index)}
            >
              <img src={searchIcon} alt="" />
              <span>
                {suggestionParts(text, query).map((part, at) =>
                  part.typed ? <span key={at}>{part.text}</span> : <b key={at}>{part.text}</b>,
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
