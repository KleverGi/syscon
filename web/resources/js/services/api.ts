import { inStore } from '../lib/catalog';
import { deviceId } from '../lib/yape';
import type {
  AdminOrder,
  ProfileInput,
  Provider,
  HistoryEntry,
  MyReviews,
  ProductQuestion,
  ProductReview,
  PublicQuestion,
  ReviewSummary,
  AdminProduct,
  AdminOrderList,
  AdminPage,
  AdminPayment,
  AuditEntry,
  InternalUse,
  IssuedPassword,
  AccountRole,
  NewAdmin,
  StaffAccount,
  Billing,
  Delivery,
  DeliveryOptions,
  Invoice,
  InvoiceCustomer,
  InvoiceSeries,
  Order,
  OrderInvoice,
  OrderNotification,
  Payment,
  Product,
  RucInfo,
  StoreSale,
  CashSession,
  CustomerMatch,
  SaleRow,
  SalesSummary,
  Profile,
  Supplier,
  CategoryMargin,
  PriceReference,
  PriceSource,
  PriceSuggestion,
  Complaint,
  ComplaintInput,
  SupplierHistory,
  SignUp,
  SupplierJob,
  User,
  DeliveryMethod,
} from '../types';

/** A card kept in Mercado Pago's vault for the next purchases. */
export type SavedCard = {
  id: string;
  paymentMethodId: string;
  lastFour: string;
  expirationMonth: number;
  expirationYear: number;
  issuerId: string | null;
};

type Envelope<T> = { success: boolean; message?: string; data: T };
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** Window event fired when the server reports that the session closed for inactivity. */
export const SESSION_EXPIRED = 'syscon:session-expired';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? '';
  let response: Response;
  try {
    response = await fetch(`/web-api${path}`, {
      credentials: 'same-origin',
      ...options,
      headers: {
        Accept: 'application/json',
        // A file upload (FormData) sets its own multipart type.
        ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        'X-CSRF-TOKEN': csrf,
        ...options.headers,
      },
    });
  } catch {
    throw new ApiError('No se pudo conectar. Comprueba tu conexión e inténtalo de nuevo.', 0);
  }
  const result = (await response.json().catch(() => null)) as Envelope<T> | null;
  // The server closed the session for inactivity; IdleSession sends the visitor to sign in.
  if (response.headers.get('X-Session-Expired')) window.dispatchEvent(new Event(SESSION_EXPIRED));
  const nextCsrf = response.headers.get('X-CSRF-TOKEN');
  const csrfMeta = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]');
  if (nextCsrf && csrfMeta) csrfMeta.content = nextCsrf;
  if (!response.ok || !result?.success) {
    // BFF validation answers `errors`; the platform's 422 envelope carries them in `data`.
    const data = result?.data as unknown;
    const validation =
      (result as (Envelope<T> & { errors?: Record<string, string[]> }) | null)?.errors ??
      (response.status === 422 && data && typeof data === 'object' && !Array.isArray(data)
        ? (data as Record<string, string[]>)
        : undefined);
    throw new ApiError(
      validation
        ? Object.values(validation).flat().join(' ')
        : (result?.message ?? 'Ocurrió un error inesperado.'),
      response.status,
    );
  }
  return result.data;
}
const json = (body: unknown) => JSON.stringify(body);
/** Query string without empty filters. */
const query = (filters: Record<string, string | number | undefined>) => {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== '') params.set(key, String(value));
  });
  const text = params.toString();
  return text ? `?${text}` : '';
};
export type OrderFilters = {
  status?: string;
  q?: string;
  from?: string;
  to?: string;
  page?: number;
  /** Store pickups: every one waiting (pending) or only those past their deadline (overdue). */
  pickup?: 'pending' | 'overdue';
  /** Only one way of delivery (e.g. AGENCY: the province shipments to prepare). */
  delivery?: DeliveryMethod;
  /** WEB: bought in the online store; STORE: sold at the shop counter. */
  channel?: 'WEB' | 'STORE';
};
export type PaymentFilters = { status?: string; q?: string; page?: number };
export const api = {
  products: () => request<Product[]>('/catalog/products'),
  /** The storefront's catalog: products without available units are left out (see inStore). */
  storeProducts: () =>
    request<Product[]>('/catalog/products').then((products) => products.filter(inStore)),
  adminProducts: () => request<AdminProduct[]>('/admin/products'),
  categories: () => request<string[]>('/catalog/categories'),
  brands: () => request<string[]>('/catalog/brands'),
  product: (id: string) => request<Product>(`/product/${encodeURIComponent(id)}`),
  register: (profile: SignUp) =>
    request<string>('/register', { method: 'POST', body: json(profile) }),
  googleLogin: (credential: string) =>
    request<{ created: boolean }>('/login/google', { method: 'POST', body: json({ credential }) }),
  /** Sends the "No soy un robot" token; the session then allows a few sign-in tries. */
  captcha: (token: string) => request<null>('/captcha', { method: 'POST', body: json({ token }) }),
  /** `login` is the account e-mail or its mobile number. */
  login: (login: string, password: string) =>
    request<unknown>('/login', { method: 'POST', body: json({ login, password }) }),
  logout: () => request<null>('/logout', { method: 'POST' }),
  /** Tells the server the visitor is still active on an open page. */
  pingSession: () => request<null>('/session/ping', { method: 'POST' }),
  me: () => request<User>('/me'),
  changePassword: (passwords: {
    currentPassword: string;
    newPassword: string;
    newPassword_confirmation: string;
  }) => request<null>('/password', { method: 'POST', body: json(passwords) }),
  orders: () => request<Order[]>('/orders'),
  order: (id: string) => request<Order>(`/orders/${encodeURIComponent(id)}`),
  /** Documents of the customer's order that SUNAT accepted (drafts are never listed). */
  lookupRuc: (ruc: string) => request<RucInfo>(`/lookup/ruc/${encodeURIComponent(ruc)}`),
  orderInvoices: (id: string) =>
    request<OrderInvoice[]>(`/orders/${encodeURIComponent(id)}/invoices`),
  profile: () => request<Profile>('/profile'),
  updateProfile: (profile: ProfileInput) =>
    request<Profile>('/profile', { method: 'PUT', body: json(profile) }),
  /** "Eliminar mi cuenta": a request the superadmin approves or rejects. */
  requestAccountDeletion: (reason: string) =>
    request<Profile>('/account-deletion', { method: 'POST', body: json({ reason }) }),
  cancelAccountDeletion: () => request<Profile>('/account-deletion', { method: 'DELETE' }),
  deliveryOptions: () => request<DeliveryOptions>('/delivery-options'),
  /** Retrying with the same idempotencyKey returns the order already created. */
  createOrder: (order: {
    items: { productId: string; quantity: number }[];
    billing: Billing;
    delivery: Delivery;
    idempotencyKey: string;
  }) => request<Order>('/orders', { method: 'POST', body: json(order) }),
  /** MANUAL returns the order's existing request; a gateway reuses its pending attempt or opens a new one. */
  createPayment: (
    orderId: string,
    provider: 'MANUAL' | 'SANDBOX' | 'MERCADOPAGO' | 'YAPE' | 'CARD' = 'MANUAL',
  ) => request<Payment>('/payments', { method: 'POST', body: json({ orderId, provider }) }),
  /** Charges a Yape token at once: approved confirms the purchase, rejected explains why. */
  payWithYape: (id: string, token: string) =>
    request<Payment>(`/payments/${encodeURIComponent(id)}/yape`, {
      method: 'POST',
      body: json({ token, deviceId: deviceId() }),
    }),
  /** Tells the server why Mercado Pago refused to make a Yape token, so it can be reviewed. */
  reportYapeTokenError: (detail: string) =>
    request<null>('/payments/yape-token-error', {
      method: 'POST',
      body: json({ detail, deviceId: Boolean(deviceId()) }),
    }).catch(() => null),
  /** Charges a card token from Mercado Pago's secure fields at once. */
  payWithCard: (
    id: string,
    card: {
      token: string;
      paymentMethodId: string;
      issuerId: string | null;
      installments: number;
      identificationType: string | null;
      identificationNumber: string | null;
      savedCardId?: string | null;
      saveCard?: boolean;
    },
  ) =>
    request<Payment & { cardSaved?: boolean }>(`/payments/${encodeURIComponent(id)}/card`, {
      method: 'POST',
      body: json({ ...card, deviceId: deviceId() }),
    }),
  /** Cards the account saved in Mercado Pago (never their numbers). */
  savedCards: () => request<SavedCard[]>('/me/cards'),
  deleteSavedCard: (id: string) =>
    request<SavedCard[]>(`/me/cards/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  paymentMethods: () =>
    request<{ manual: boolean; gateways: string[]; mercadoPagoPublicKey?: string | null }>(
      '/payment-methods',
    ),
  payment: (id: string) => request<Payment>(`/payments/${encodeURIComponent(id)}`),
  /** Uploads a product photo (JPG, PNG or WebP up to 3 MB) and returns its public URL. */
  uploadProductImage: (image: File) => {
    const form = new FormData();
    form.append('image', image);
    return request<{ url: string }>('/admin/product-images', { method: 'POST', body: form });
  },
  saveProduct: (product: Omit<Product, 'id'>) =>
    request<Product>('/admin/products', { method: 'POST', body: json(product) }),
  adminOrders: (filters: OrderFilters) => request<AdminOrderList>(`/admin/orders${query(filters)}`),
  adminOrder: (id: string) => request<AdminOrder>(`/admin/orders/${encodeURIComponent(id)}`),
  /** Store counter: the purchase waiting for pickup with this 6-digit code. */
  pickupLookup: (code: string) =>
    request<AdminOrder>(`/admin/orders/pickup/${encodeURIComponent(code)}`),
  pickUp: (id: string, code: string) =>
    request<Order>(`/admin/orders/${encodeURIComponent(id)}/pickup`, {
      method: 'POST',
      body: json({ code }),
    }),
  adminPayments: (filters: PaymentFilters) =>
    request<AdminPage<AdminPayment>>(`/admin/payments${query(filters)}`),
  createSale: (sale: {
    items: { productId: string; quantity: number }[];
    customerId: string | null;
    /** null: a sale without boleta or factura (it can be issued later from Comprobantes). */
    billing: Billing | null;
    payment: { method: string; reference: string | null; confirmed: boolean };
    idempotencyKey: string;
  }) => request<StoreSale>('/admin/sales', { method: 'POST', body: json(sale) }),
  cashCurrent: () => request<CashSession | null>('/admin/cash/current'),
  openCash: (openingAmount: string) =>
    request<CashSession>('/admin/cash/open', { method: 'POST', body: json({ openingAmount }) }),
  cashMovement: (movement: { type: 'IN' | 'OUT'; amount: string; reason: string }) =>
    request<CashSession>('/admin/cash/movements', { method: 'POST', body: json(movement) }),
  closeCash: (countedCash: string, notes: string) =>
    request<CashSession>('/admin/cash/close', {
      method: 'POST',
      body: json({ countedCash, notes: notes || null }),
    }),
  cashSessions: (page: number) =>
    request<AdminPage<CashSession>>(`/admin/cash/sessions${query({ page })}`),
  searchCustomers: (q: string) => request<CustomerMatch[]>(`/admin/customers${query({ q })}`),
  salesSummary: (period: { from: string; to: string }) =>
    request<SalesSummary>(`/admin/reports/summary${query(period)}`),
  sales: (filters: { from: string; to: string; page: number; mismatched?: string }) =>
    request<AdminPage<SaleRow>>(`/admin/reports/sales${query(filters)}`),
  /** CSV with every sale of the period, downloaded by the browser. */
  salesCsvUrl: (filters: { from: string; to: string; mismatched?: string }) =>
    `/web-api/admin/reports/sales${query({ ...filters, format: 'csv' })}`,
  resendNotification: (id: string) =>
    request<OrderNotification>(`/admin/notifications/${encodeURIComponent(id)}/resend`, {
      method: 'POST',
    }),
  setOrderStatus: (id: string, status: string) =>
    request<Order>(`/admin/orders/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: json({ status }),
    }),
  submitProof: (id: string, proof: { method: string; operationNumber: string; proof: File }) => {
    const form = new FormData();
    form.append('method', proof.method);
    form.append('operationNumber', proof.operationNumber);
    form.append('proof', proof.proof);
    return request<Payment>(`/payments/${encodeURIComponent(id)}/proof`, {
      method: 'POST',
      body: form,
    });
  },
  /** The screenshot or PDF of a Yape payment, opened in a new tab. */
  paymentProofUrl: (id: string) => `/web-api/payments/${encodeURIComponent(id)}/proof`,
  rejectPayment: (id: string, reason: string) =>
    request<Payment>(`/admin/payments/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
      body: json({ reason }),
    }),
  confirmPayment: (id: string, reference: string) =>
    request<Payment>(`/admin/payments/${encodeURIComponent(id)}/confirm`, {
      method: 'POST',
      body: json({ reference }),
    }),
  provider: () => request<Provider>('/provider'),
  submitComplaint: (sheet: ComplaintInput) =>
    request<Complaint>('/complaints', { method: 'POST', body: json(sheet) }),
  complaints: (status?: Complaint['status']) =>
    request<Complaint[]>(`/admin/complaints${query({ status })}`),
  respondComplaint: (id: string, response: string) =>
    request<Complaint>(`/admin/complaints/${encodeURIComponent(id)}/respond`, {
      method: 'POST',
      body: json({ response }),
    }),
  // Historial, Preguntas y Opiniones
  history: () => request<HistoryEntry[]>('/me/history'),
  recordView: (productId: string) =>
    request<null>(`/me/history/${encodeURIComponent(productId)}`, { method: 'POST' }),
  forgetView: (productId: string) =>
    request<null>(`/me/history/${encodeURIComponent(productId)}`, { method: 'DELETE' }),
  clearHistory: () => request<null>('/me/history', { method: 'DELETE' }),
  productQuestions: (productId: string) =>
    request<PublicQuestion[]>(`/product/${encodeURIComponent(productId)}/questions`),
  askQuestion: (productId: string, question: string) =>
    request<ProductQuestion>(`/product/${encodeURIComponent(productId)}/questions`, {
      method: 'POST',
      body: json({ question }),
    }),
  myQuestions: () => request<ProductQuestion[]>('/me/questions'),
  productReviews: (productId: string) =>
    request<ReviewSummary>(`/product/${encodeURIComponent(productId)}/reviews`),
  saveReview: (productId: string, review: { rating: number; comment: string }) =>
    request<ProductReview>(`/product/${encodeURIComponent(productId)}/review`, {
      method: 'PUT',
      body: json(review),
    }),
  myReviews: () => request<MyReviews>('/me/reviews'),
  adminQuestions: (status?: ProductQuestion['status']) =>
    request<ProductQuestion[]>(`/admin/questions${query({ status })}`),
  answerQuestion: (id: string, answer: string) =>
    request<ProductQuestion>(`/admin/questions/${encodeURIComponent(id)}/answer`, {
      method: 'POST',
      body: json({ answer }),
    }),
  hideQuestion: (id: string) =>
    request<ProductQuestion>(`/admin/questions/${encodeURIComponent(id)}/hide`, { method: 'POST' }),
  adminReviews: () => request<ProductReview[]>('/admin/reviews'),
  setReviewHidden: (id: string, hidden: boolean) =>
    request<ProductReview>(`/admin/reviews/${encodeURIComponent(id)}/visibility`, {
      method: 'POST',
      body: json({ hidden }),
    }),
  priceSuggestions: () => request<PriceSuggestion[]>('/admin/pricing/suggestions'),
  approvePrice: (productId: string, price: string) =>
    request<{ productId: string; price: string }>(`/admin/pricing/products/${productId}/approve`, {
      method: 'POST',
      body: json({ price }),
    }),
  dismissPrice: (productId: string) =>
    request<null>(`/admin/pricing/products/${productId}/dismiss`, { method: 'POST' }),
  priceSources: () => request<PriceSource[]>('/admin/pricing/sources'),
  savePriceSource: (source: { name: string; website: string; active?: boolean }, id?: string) =>
    request<PriceSource>(id ? `/admin/pricing/sources/${id}` : '/admin/pricing/sources', {
      method: id ? 'PATCH' : 'POST',
      body: json(source),
    }),
  priceReferences: () => request<PriceReference[]>('/admin/pricing/references'),
  savePriceReference: (reference: {
    productId: string;
    sourceId: string;
    url: string;
    price?: string;
  }) =>
    request<PriceReference>('/admin/pricing/references', {
      method: 'POST',
      body: json(reference),
    }),
  manualReferencePrice: (id: string, price: string) =>
    request<PriceReference>(`/admin/pricing/references/${id}/price`, {
      method: 'POST',
      body: json({ price }),
    }),
  refreshReference: (id: string) =>
    request<PriceReference>(`/admin/pricing/references/${id}/refresh`, { method: 'POST' }),
  deleteReference: (id: string) =>
    request<null>(`/admin/pricing/references/${id}`, { method: 'DELETE' }),
  categoryMargins: () => request<CategoryMargin[]>('/admin/pricing/margins'),
  saveCategoryMargin: (categoryId: string, margin: string | null) =>
    request<CategoryMargin>(`/admin/pricing/margins/${categoryId}`, {
      method: 'PUT',
      body: json({ margin }),
    }),
  suppliers: () => request<Supplier[]>('/admin/suppliers'),
  createSupplier: (supplier: { name: string; feedUrl: string; minIntervalMinutes: number }) =>
    request<Supplier>('/admin/suppliers', { method: 'POST', body: json(supplier) }),
  runSupplier: (id: string) =>
    request<SupplierJob>(`/admin/suppliers/${encodeURIComponent(id)}/run`, { method: 'POST' }),
  supplierJobs: () => request<SupplierJob[]>('/admin/supplier-jobs'),
  supplierHistory: (jobId: string) =>
    request<SupplierHistory[]>(`/admin/supplier-jobs/${encodeURIComponent(jobId)}/history`),
  users: (filters: {
    role?: string;
    status?: string;
    deletion?: 'requested' | '';
    q?: string;
    page?: number;
  }) =>
    request<AdminPage<StaffAccount> & { counts?: { staff: number; customers: number } }>(
      `/admin/users${query(filters)}`,
    ),
  createAdmin: (admin: NewAdmin) =>
    request<IssuedPassword>('/admin/users', { method: 'POST', body: json(admin) }),
  validateUser: (id: string) =>
    request<StaffAccount>(`/admin/users/${encodeURIComponent(id)}/validate`, { method: 'POST' }),
  suspendUser: (id: string) =>
    request<StaffAccount>(`/admin/users/${encodeURIComponent(id)}/suspend`, { method: 'POST' }),
  reactivateUser: (id: string) =>
    request<StaffAccount>(`/admin/users/${encodeURIComponent(id)}/reactivate`, { method: 'POST' }),
  /** `permissions` only for an admin; null keeps the standard modules. */
  changeUserRole: (id: string, role: AccountRole, permissions: string[] | null = null) =>
    request<StaffAccount>(`/admin/users/${encodeURIComponent(id)}/role`, {
      method: 'POST',
      body: json(role === 'ADMIN' && permissions ? { role, permissions } : { role }),
    }),
  /** `null` goes back to the standard admin permissions. */
  setUserPermissions: (id: string, permissions: string[] | null) =>
    request<StaffAccount>(`/admin/users/${encodeURIComponent(id)}/permissions`, {
      method: 'PUT',
      body: json(permissions === null ? { default: true } : { permissions }),
    }),
  /** Personal data of one admin (superadmin only). */
  updateUser: (id: string, data: Omit<NewAdmin, 'role' | 'permissions'>) =>
    request<StaffAccount>(`/admin/users/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: json(data),
    }),
  approveDeletion: (id: string) =>
    request<StaffAccount>(`/admin/users/${encodeURIComponent(id)}/approve-deletion`, {
      method: 'POST',
    }),
  rejectDeletion: (id: string) =>
    request<StaffAccount>(`/admin/users/${encodeURIComponent(id)}/reject-deletion`, {
      method: 'POST',
    }),
  resetUserPassword: (id: string) =>
    request<IssuedPassword>(`/admin/users/${encodeURIComponent(id)}/reset-password`, {
      method: 'POST',
    }),
  audit: (filters: { userId?: string; role?: string; from?: string; to?: string; page?: number }) =>
    request<AdminPage<AuditEntry>>(`/admin/audit${query(filters)}`),
  internalUses: (page: number) =>
    request<AdminPage<InternalUse>>(`/admin/internal-uses${query({ page })}`),
  createInternalUse: (use: { productId: string; quantity: number; reason: string }) =>
    request<InternalUse>('/admin/internal-uses', { method: 'POST', body: json(use) }),
  /** A list of products withdrawn together with one reason: all of them or none. */
  createInternalUses: (use: {
    reason: string;
    /** `unpublish`: the product also leaves the store ("Sacar del catálogo"). */
    items: { productId: string; quantity: number; unpublish?: boolean }[];
  }) =>
    request<{ items: InternalUse[] }>('/admin/internal-uses', { method: 'POST', body: json(use) }),
  /** A supply for internal use (tape, paper…): never published; the same name adds stock. */
  createInternalSupply: (supply: { name: string; quantity: number }) =>
    request<AdminProduct>('/admin/internal-supplies', { method: 'POST', body: json(supply) }),
  /** The platform assigns series and number; asking again for the order's document returns it. */
  createInvoice: (
    invoice: InvoiceCustomer & {
      orderId: string;
      type: string;
      series: string | null;
      referencedSerialNumber: string | null;
      /** Notes: reason (catalog 09/10), explanation and, depending on it, items or amount. */
      noteCode?: string;
      noteReason?: string;
      amount?: string;
      items?: { productId: string; quantity: number }[];
    },
  ) => request<Invoice>('/admin/invoices', { method: 'POST', body: json(invoice) }),
  invoice: (id: string) => request<Invoice>(`/admin/invoices/${encodeURIComponent(id)}`),
  /** Draft only: fixes the customer before the document is sent. */
  updateInvoice: (id: string, customer: InvoiceCustomer) =>
    request<Invoice>(`/admin/invoices/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: json(customer),
    }),
  invoiceSeries: () => request<InvoiceSeries[]>('/admin/invoice-series'),
  createInvoiceSeries: (series: { type: string; series: string; startAfter: number }) =>
    request<InvoiceSeries>('/admin/invoice-series', { method: 'POST', body: json(series) }),
  setInvoiceSeriesActive: (id: number, active: boolean) =>
    request<InvoiceSeries>(`/admin/invoice-series/${id}`, {
      method: 'PATCH',
      body: json({ active }),
    }),
  voidInvoice: (id: string, reason: string) =>
    request<Invoice>(`/admin/invoices/${encodeURIComponent(id)}/void`, {
      method: 'POST',
      body: json({ reason }),
    }),
  checkInvoiceVoid: (id: string) =>
    request<Invoice>(`/admin/invoices/${encodeURIComponent(id)}/void/check`, { method: 'POST' }),
  reconcileInvoice: (id: string) =>
    request<Invoice>(`/admin/invoices/${encodeURIComponent(id)}/reconcile`, { method: 'POST' }),
  submitInvoice: (id: string) =>
    request<Invoice>(`/admin/invoices/${encodeURIComponent(id)}/submit`, { method: 'POST' }),
};
