import { useEffect, useState } from 'react';
import type { MouseEvent } from 'react';
import { PreviewNotice, stopPreviewPurchase } from '../shared/PreviewNotice';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import cartIcon from '../../../images/header/cart.svg';
import logo from '../../../images/header/logo-grupo-syscon.jpg';
import wordmark from '../../../images/header/logo-syscon-palabra.png';
import { cartTotal } from '../../lib/cart';
import { canUseBackoffice, initials } from '../../lib/auth';
import { AccountMenu, fullName } from './AccountMenu';
import { money, useShop } from '../../state';
import { CloseIcon, MenuIcon, StoreIcon } from '../icons';
import { CategoryMenu } from './CategoryMenu';
import { BackToPanel } from './BackToPanel';
import { SearchBox } from './SearchBox';
import { FiconHeaderPromo } from '../home/FiconBanner';

/** Company contact data shown in the footer and the contact page. */
export const company = {
  city: 'Juliaca, Puno, Perú',
  phone: '983 760 153',
  phoneHref: 'tel:+51983760153',
  email: 'contacto@gruposyscon.pe',
  salesEmail: 'ventas@gruposyscon.pe',
  whatsappLabel: '+51 983 760 153',
  whatsappHref: 'https://wa.me/51983760153',
};

/**
 * The SYSCON logo linking home. `clear` is the version for the brand-blue header: the
 * SYSCON wordmark as an image and its small lines as real text, so they stay legible.
 */
export function Brand({ clear = false }: { clear?: boolean }) {
  return (
    <Link
      to="/"
      className={`brand${clear ? ' is-clear' : ''}`}
      aria-label="Grupo SYSCON Tecnología Informática, ir al inicio"
      title="Ir al inicio"
    >
      {clear ? (
        <span className="brand-lockup" aria-hidden="true">
          <small className="brand-lockup-top">GRUPO</small>
          <img src={wordmark} alt="" width={200} height={40} />
          <small className="brand-lockup-bottom">
            TECNOLOGÍA <b>INFORMÁTICA</b>
          </small>
        </span>
      ) : (
        <img className="brand-image" src={logo} alt="" width={158} height={44} />
      )}
    </Link>
  );
}

const mainLinks = [
  { to: '/categorias', label: 'Categorías' },
  { to: '/nosotros', label: 'Nosotros' },
  { to: '/contacto', label: 'Contacto' },
];

export function Header() {
  const { user, cart, count, logout } = useShop();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const staff = canUseBackoffice(user);
  // The superadmin sees the store as customers do; buying clicks only show a notice.
  const guard = (event: MouseEvent) => stopPreviewPurchase(user, event);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.search, location.hash]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // Leave at once for the home page (a protected page would otherwise jump to the sign-in
  // form), then close the session.
  const signOut = async () => {
    setOpen(false);
    navigate('/', { replace: true });
    window.scrollTo({ top: 0 });
    await logout();
  };

  return (
    <>
      {staff && user && <BackToPanel user={user} />}
      <PreviewNotice />
      <header className="store-header">
        <div className="store-mainbar">
          <div className="container store-mainbar-row">
            <Brand clear />
            <SearchBox />
            <FiconHeaderPromo />
            <div className="store-actions store-actions-compact">
              {
                <Link
                  to="/carrito"
                  onClick={guard}
                  className="store-cart"
                  aria-label={
                    count
                      ? `Carrito con ${count} ${count === 1 ? 'producto' : 'productos'}`
                      : 'Carrito'
                  }
                >
                  <span className="store-cart-icon">
                    <img src={cartIcon} alt="" />
                    {count > 0 && <span className="store-badge">{count}</span>}
                  </span>
                  {count > 0 && (
                    <span className="store-cart-text">
                      <small>Carrito</small>
                      <strong>{money(cartTotal(cart))}</strong>
                    </span>
                  )}
                </Link>
              }
              <button
                type="button"
                className="menu-toggle"
                aria-expanded={open}
                aria-controls="store-menu"
                aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
                onClick={() => setOpen((value) => !value)}
              >
                {open ? <CloseIcon /> : <MenuIcon />}
              </button>
            </div>
          </div>
        </div>
        <div className="store-navbar">
          <div className="container store-navbar-row">
            <Link className="store-pickup" to="/contacto" title="Dónde recoger tu compra">
              <StoreIcon size={20} />
              <span>
                <small>Retira en tienda</small>
                {company.city.replace(/, Perú$/, '')}
              </span>
            </Link>
            <nav className="store-nav" aria-label="Navegación principal">
              {mainLinks.map((link) =>
                link.to === '/categorias' ? (
                  <CategoryMenu key={link.to} />
                ) : (
                  <NavLink key={link.to} to={link.to}>
                    {link.label}
                  </NavLink>
                ),
              )}
            </nav>
            <div className="store-actions store-actions-full">
              <nav className="store-account" aria-label="Cuenta">
                {user ? (
                  <>
                    <AccountMenu user={user} onSignOut={() => void signOut()} />
                    <Link to="/cuenta/pedidos" onClick={guard}>
                      Mis compras
                    </Link>
                  </>
                ) : (
                  <>
                    <Link to="/registro">Crea tu cuenta</Link>
                    <Link to="/ingresar">Ingresa</Link>
                    <Link to="/cuenta/pedidos">Mis compras</Link>
                  </>
                )}
              </nav>
              {
                <Link
                  to="/carrito"
                  onClick={guard}
                  className="store-cart"
                  aria-label={
                    count
                      ? `Carrito con ${count} ${count === 1 ? 'producto' : 'productos'}`
                      : 'Carrito'
                  }
                >
                  <span className="store-cart-icon">
                    <img src={cartIcon} alt="" />
                    {count > 0 && <span className="store-badge">{count}</span>}
                  </span>
                  {count > 0 && (
                    <span className="store-cart-text">
                      <small>Carrito</small>
                      <strong>{money(cartTotal(cart))}</strong>
                    </span>
                  )}
                </Link>
              }
            </div>
          </div>
        </div>
        <div id="store-menu" className="store-menu" hidden={!open}>
          <nav className="container" aria-label="Menú">
            <div className="store-menu-main">
              <NavLink to="/catalogo">Catálogo general</NavLink>
              {mainLinks.map((link) => (
                <NavLink key={link.to} to={link.to}>
                  {link.label}
                </NavLink>
              ))}
            </div>
            <div className="store-menu-account">
              {user ? (
                <>
                  <span className="store-menu-user">
                    <span className="account-avatar" aria-hidden="true">
                      {initials(user)}
                    </span>
                    <span>
                      <strong>{fullName(user)}</strong>
                      <small>{user.email}</small>
                    </span>
                  </span>
                  <NavLink to="/cuenta/perfil">Mi perfil</NavLink>
                  <NavLink to="/cuenta/pedidos" onClick={guard}>
                    Compras
                  </NavLink>
                  <NavLink to="/cuenta/historial">Historial</NavLink>
                  <NavLink to="/cuenta/preguntas">Preguntas</NavLink>
                  <NavLink to="/cuenta/opiniones">Opiniones</NavLink>
                  {staff && (
                    <NavLink to="/admin" className="store-menu-panel">
                      Volver a mi panel de trabajo
                    </NavLink>
                  )}
                  <button type="button" onClick={() => void signOut()}>
                    Salir
                  </button>
                </>
              ) : (
                <>
                  <NavLink to="/ingresar">Iniciar sesión</NavLink>
                  <NavLink to="/registro">Crear cuenta</NavLink>
                  <NavLink to="/cuenta/pedidos">Mis compras</NavLink>
                </>
              )}
            </div>
          </nav>
        </div>
      </header>
    </>
  );
}
