import { IdleSession } from './components/IdleSession';
import { StrictMode, lazy, Suspense, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { StateProvider, useShop } from './state';
import { AddToCartProvider } from './components/cart/AddToCartDialog';
import { Layout, Loading, RequireAuth } from './ui';
import { AccountLayout } from './components/account/AccountLayout';
import '../css/app.css';

const Home = lazy(() => import('./pages/Home').then((module) => ({ default: module.Home })));
const Catalog = lazy(() =>
  import('./pages/Catalog').then((module) => ({ default: module.Catalog })),
);
const ProductPage = lazy(() =>
  import('./pages/ProductPage').then((module) => ({ default: module.ProductPage })),
);
const Cart = lazy(() => import('./pages/Cart').then((module) => ({ default: module.Cart })));
const AccountCart = lazy(() =>
  import('./pages/Cart').then((module) => ({ default: module.AccountCart })),
);
const Auth = lazy(() => import('./pages/Auth').then((module) => ({ default: module.Auth })));
const Checkout = lazy(() =>
  import('./pages/Checkout').then((module) => ({ default: module.Checkout })),
);
const YapePayment = lazy(() =>
  import('./pages/YapePayment').then((module) => ({ default: module.YapePayment })),
);
const OrderPage = lazy(() =>
  import('./pages/OrderPage').then((module) => ({ default: module.OrderPage })),
);
const Orders = lazy(() => import('./pages/Orders').then((module) => ({ default: module.Orders })));
const ProfileHome = lazy(() =>
  import('./pages/Profile').then((module) => ({ default: module.ProfileHome })),
);
const History = lazy(() =>
  import('./pages/History').then((module) => ({ default: module.History })),
);
const MyQuestions = lazy(() =>
  import('./pages/MyQuestions').then((module) => ({ default: module.MyQuestions })),
);
const MyReviews = lazy(() =>
  import('./pages/MyReviews').then((module) => ({ default: module.MyReviews })),
);
const Account = lazy(() =>
  import('./pages/Account').then((module) => ({ default: module.Account })),
);
const Backoffice = lazy(() =>
  import('./pages/backoffice/Backoffice').then((module) => ({ default: module.Backoffice })),
);
const About = lazy(() => import('./pages/About').then((module) => ({ default: module.About })));
const Ficon = lazy(() => import('./pages/Ficon').then((module) => ({ default: module.Ficon })));
const InfoPage = lazy(() =>
  import('./pages/InfoPage').then((module) => ({ default: module.InfoPage })),
);
const Complaints = lazy(() =>
  import('./pages/Complaints').then((module) => ({ default: module.Complaints })),
);
const Recover = lazy(() =>
  import('./pages/Recover').then((module) => ({ default: module.Recover })),
);
const Categories = lazy(() =>
  import('./pages/Categories').then((module) => ({ default: module.Categories })),
);
const Offers = lazy(() => import('./pages/Offers').then((module) => ({ default: module.Offers })));
const Contact = lazy(() =>
  import('./pages/Contact').then((module) => ({ default: module.Contact })),
);
const ChangePassword = lazy(() =>
  import('./pages/ChangePassword').then((module) => ({ default: module.ChangePassword })),
);
const NotFound = lazy(() =>
  import('./pages/NotFound').then((module) => ({ default: module.NotFound })),
);

function StoreRoutes() {
  return (
    <Layout>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/catalogo" element={<Catalog />} />
          <Route path="/producto/:id" element={<ProductPage />} />
          <Route
            path="/carrito"
            element={
              <RequireAuth>
                <Cart />
              </RequireAuth>
            }
          />
          <Route
            path="/checkout"
            element={
              <RequireAuth>
                <Checkout />
              </RequireAuth>
            }
          />
          <Route
            path="/pagar/yape/:id"
            element={
              <RequireAuth>
                <YapePayment />
              </RequireAuth>
            }
          />
          <Route
            path="/pedido/:id"
            element={
              <RequireAuth>
                <OrderPage />
              </RequireAuth>
            }
          />
          <Route path="/nosotros" element={<About />} />
          <Route path="/categorias" element={<Categories />} />
          <Route path="/ofertas" element={<Offers />} />
          <Route path="/contacto" element={<Contact />} />
          <Route path="/libro-de-reclamaciones" element={<Complaints />} />
          <Route path="/ficon" element={<Ficon />} />
          <Route
            path="/terminos-y-condiciones"
            element={<InfoPage slug="terminos-y-condiciones" />}
          />
          <Route path="/privacidad" element={<InfoPage slug="privacidad" />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}

/** A temporary password from the superadmin must be replaced before using any page. */
function PasswordGate({ children }: { children: ReactNode }) {
  const { user } = useShop();
  return user?.mustChangePassword ? <ChangePassword /> : children;
}

function App() {
  return (
    <StateProvider>
      <BrowserRouter>
        <IdleSession />
        <AddToCartProvider>
          <Suspense fallback={<Loading />}>
            <PasswordGate>
              <Routes>
                {/* The backoffice has its own layout, separate from the public store. */}
                <Route
                  path="/admin/*"
                  element={
                    <RequireAuth>
                      <Backoffice />
                    </RequireAuth>
                  }
                />
                {/* Authentication forms reuse the storefront header. */}
                <Route path="/ingresar" element={<Auth />} />
                <Route path="/registro" element={<Auth register />} />
                <Route path="/recuperar" element={<Recover />} />
                {/* The customer portal has its own sidebar layout (Figma "Client / Mi cuenta"). */}
                {[
                  { path: '/cuenta/productos', title: 'Productos', page: <Catalog /> },
                  { path: '/cuenta/soporte', title: 'Ayuda y contacto', page: <Contact /> },
                  { path: '/cuenta/nosotros', title: 'Sobre SYSCON', page: <About /> },
                ].map(({ path, title, page }) => (
                  <Route
                    key={path}
                    path={path}
                    element={
                      <RequireAuth>
                        <AccountLayout title={title}>
                          <div
                            className={
                              path === '/cuenta/productos' ? 'portal-catalog' : 'portal-page'
                            }
                          >
                            {page}
                          </div>
                        </AccountLayout>
                      </RequireAuth>
                    }
                  />
                ))}
                <Route
                  path="/cuenta/seleccion"
                  element={
                    <RequireAuth>
                      <Offers />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/cuenta"
                  element={
                    <RequireAuth>
                      <Account />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/cuenta/carrito"
                  element={
                    <RequireAuth>
                      <AccountCart />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/cuenta/pedidos"
                  element={
                    <RequireAuth>
                      <Orders />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/cuenta/perfil"
                  element={
                    <RequireAuth>
                      <ProfileHome />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/cuenta/historial"
                  element={
                    <RequireAuth>
                      <History />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/cuenta/preguntas"
                  element={
                    <RequireAuth>
                      <MyQuestions />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/cuenta/opiniones"
                  element={
                    <RequireAuth>
                      <MyReviews />
                    </RequireAuth>
                  }
                />
                <Route path="*" element={<StoreRoutes />} />
              </Routes>
            </PasswordGate>
          </Suspense>
        </AddToCartProvider>
      </BrowserRouter>
    </StateProvider>
  );
}
createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
