export type Product = {
  id: string;
  sku: string;
  name: string;
  price: number;
  stock: number;
  imageUrl: string | null;
  category: string | null;
  brand: string | null;
  active: boolean;
  description?: string | null;
  specifications?: string | null;
};
export type AdminProduct = Product & { physicalStock: number; reservedStock: number };
/** Billing data chosen at checkout; the order keeps it as a copy (SUNAT catalogs 01 and 06). */
export type Billing = {
  type: '01' | '03';
  /** 0: no document, only boletas under S/ 700 (number "-"). */
  documentType: '0' | '1' | '4' | '6' | '7';
  documentNumber: string;
  name: string;
  address?: string | null;
  /** What the platform verified about the RUC when the order was placed. */
  verification?: RucVerification | null;
};
export type RucVerification = {
  found: boolean;
  name?: string;
  status?: string;
  condition?: string;
  source: string;
  checkedAt: string;
};
/** GET /lookup/ruc/{ruc}. */
export type RucInfo = RucVerification & { ruc: string; address?: string | null; active?: boolean };
/** AGENCY: shipped to the provinces through a transport agency, freight paid at destination. */
export type DeliveryMethod = 'PICKUP' | 'DELIVERY' | 'AGENCY';
/** Delivery chosen at checkout; the cost is always set by the platform. */
export type Delivery = {
  method: DeliveryMethod;
  cost?: string;
  contactName: string;
  contactPhone: string;
  /** Home address, or the destination branch of the agency. */
  address?: string | null;
  district?: string | null;
  reference?: string | null;
  agency?: string | null;
  department?: string | null;
  city?: string | null;
  /** DNI of whoever picks the parcel up at the agency. */
  recipientDocument?: string | null;
  /** Province shipment: the agency's tracking number, set when it is dispatched. */
  tracking?: string | null;
  shippedAt?: string | null;
};
/** GET /orders/delivery-options: what the checkout can offer and what each option costs. */
export type DeliveryOptions = {
  pickup: { enabled: boolean; cost: string; address: string | null; hours: string | null };
  /** Optional while the platform is older than agency shipping. */
  agency?: {
    enabled: boolean;
    cost: string;
    paysAtDestination: boolean;
    agencies: string[];
    departments: string[];
  };
};
export type Order = {
  /** Unpaid purchase: products that no longer have enough stock (do not pay for them). */
  unavailable?: string[];
  id: string;
  status: string;
  /** Decimal string from the platform, e.g. "159.70". */
  total: string;
  customerId?: string;
  /** WEB (online checkout) or STORE (direct sale by staff). */
  channel?: 'WEB' | 'STORE';
  /** Methods of payments actually approved for this order. Empty while unpaid. */
  paymentMethods?: string[];
  /** Null for orders created before billing data was captured. */
  billing?: Billing | null;
  /** Null for orders created before the delivery method was captured. */
  delivery?: Delivery | null;
  /** Products only; `total` adds the delivery cost. */
  subtotal?: string;
  /** Prices include IGV: base and tax split from `total` (null rate on very old payloads). */
  taxes?: TaxSummary;
  createdAt?: string | null;
  /** While unpaid: when the stock reservation ends and the order expires (null = never). */
  expiresAt?: string | null;
  /** Store pickup once paid: the code is shown only to the customer (null for staff). */
  pickup?: OrderPickup | null;
  /** The approved payment of the purchase (the latest), for its detail page. */
  paidWith?: OrderPaidWith | null;
  /** Current boleta or factura (accepted by SUNAT, not annulled), to open or download its PDF. */
  receipt?: { id: string; type: '01' | '03'; serialNumber: string } | null;
  details: {
    productId: string;
    sku: string;
    name: string;
    /** Current photo of the product, if it has one. */
    image?: string | null;
    quantity: number;
    unitPrice: string;
    lineTotal?: string;
    taxableAmount?: string;
    taxAmount?: string;
  }[];
};
export type TaxSummary = { rate: string; taxableAmount: string; taxAmount: string };
export type Payment = {
  id: string;
  orderId: string;
  provider: string;
  status: string;
  amount: string;
  paymentUrl?: string | null;
  externalReference?: string | null;
  createdAt?: string | null;
  confirmedAt?: string | null;
  /** Backoffice only: e-mail of whoever confirmed it. */
  confirmedBy?: string | null;
  /** Yape checked by hand (until 01/12/2026): how it was paid and the proof the customer sent. */
  method?: 'TRANSFER' | 'YAPE' | 'PLIN' | null;
  operationNumber?: string | null;
  hasProof?: boolean;
  submittedAt?: string | null;
  /** Why the last proof was rejected, shown to the customer. */
  reviewNote?: string | null;
};
/** Row of the backoffice payments inbox (GET /admin/payments). */
export type AdminPayment = Payment & {
  customerEmail: string;
  orderStatus: string;
  orderExpiresAt: string | null;
};
export type AdminPage<T> = { items: T[]; page: number; perPage: number; total: number };
/** GET /admin/reports/summary: period figures (Lima days) plus current snapshots. */
export type SalesSummary = {
  period: { from: string; to: string; timezone: string };
  sales: {
    orders: number;
    total: string;
    taxableAmount: string;
    taxAmount: string;
    deliveryTotal: string;
    averageTicket: string;
    byDay: { date: string; orders: number; total: string }[];
    byChannel: Record<'WEB' | 'STORE', { orders: number; total: string }>;
    byPaymentMethod: { method: string; payments: number; total: string }[];
  };
  releasedOrders: Record<'CANCELLED' | 'EXPIRED', { orders: number; total: string }>;
  pendingPayments: {
    orders: number;
    total: string;
    oldestCreatedAt: string | null;
    expiringIn24h: number;
  };
  /** Units in unpaid orders; they do not hold stock (it is taken when the payment is confirmed). */
  reservations: { units: number; products: number; value: string };
  invoices: { type: string; byStatus: Record<string, number>; acceptedTotal: string }[];
  reconciliation: {
    paidOrdersTotal: string;
    approvedPaymentsTotal: string;
    netInvoicedTotal: string;
    ordersWithoutInvoice: number;
    mismatchedOrders: number;
  };
};
/** GET /admin/reports/sales: one sold order with its payment and documents. */
export type SaleRow = {
  orderId: string;
  channel: 'WEB' | 'STORE';
  paidAt: string;
  status: string;
  customerEmail: string;
  billingName: string | null;
  billingDocument: string | null;
  total: string;
  taxableAmount: string;
  taxAmount: string;
  deliveryCost: string;
  paidAmount: string;
  paymentReferences: string[];
  invoices: { id: string; type: string; serialNumber: string; status: string; total: string }[];
  netInvoiced: string;
  issues: string[];
  reconciled: boolean;
};
/** Row of the backoffice orders inbox (GET /admin/orders). */
export type OrderPaidWith = {
  /** YAPE, MERCADOPAGO, MANUAL (Yape/Plin with proof: see method), CASH, CARD… */
  provider: string;
  method: string | null;
  amount: string;
  /** Mercado Pago payment id ("MP-…") or the operation number. */
  reference: string | null;
  paidAt: string | null;
};
export type OrderPickup = {
  code: string | null;
  /** Last day to pick it up; past it the backoffice flags the purchase. */
  until: string | null;
  pickedUpAt: string | null;
  overdue: boolean;
};
export type AdminOrderSummary = {
  id: string;
  status: string;
  total: string;
  createdAt: string | null;
  expiresAt: string | null;
  customer: { id: string; email: string; name: string | null };
  billing: { type: '01' | '03'; documentNumber: string; name: string } | null;
  deliveryMethod: DeliveryMethod | null;
  /** WEB: online store; STORE: shop counter sale. */
  channel?: 'WEB' | 'STORE';
  /** Province shipments: agency and destination. */
  destination?: {
    agency: string | null;
    city: string | null;
    department: string | null;
    contactName: string | null;
  } | null;
  pickupUntil?: string | null;
  /** 6-digit code the customer shows to pick up the purchase at the office. */
  pickupCode?: string | null;
  /** Province shipment: the agency's tracking number once dispatched. */
  tracking?: string | null;
  pickupOverdue?: boolean;
  payment: { id: string; status: string } | null;
  invoice: { id: string; serialNumber: string; status: string } | null;
};
export type AdminOrderList = AdminPage<AdminOrderSummary> & {
  counts: Record<string, number>;
  /** Paid store pickups past their deadline. */
  pickupOverdue?: number;
  /** Paid store pickups still waiting for the customer. */
  pickupPending?: number;
  /** Paid province shipments still to prepare and dispatch. */
  agencyToPrepare?: number;
  /** Sales registered at the shop counter today. */
  storeSalesToday?: number;
};
export type OrderEvent = {
  type: string;
  from: string | null;
  to: string | null;
  reference: string | null;
  /** E-mail of the user who acted; null with `system` when the platform did it. */
  actor: string | null;
  system: boolean;
  at: string | null;
};
/** GET /admin/orders/{id}: the order with everything related to it. */
export type AdminOrder = Order & {
  customer: {
    id: string;
    email: string;
    name: string | null;
    phone: string | null;
    documentType: string | null;
    documentNumber: string | null;
  } | null;
  payments: Payment[];
  invoices: {
    id: string;
    type: string;
    serialNumber: string;
    status: string;
    total: string;
    createdAt: string | null;
  }[];
  events: OrderEvent[];
  /** Customer emails of the order (outbox), oldest first. */
  notifications?: OrderNotification[];
};
/** Order returned by POST /admin/sales, with the approved counter payment. */
export type StoreSale = Order & { payment: Payment | null };
/** Cash register of the staff member (GET /admin/cash/current and history). */
export type CashSession = {
  id: string;
  status: 'OPEN' | 'CLOSED';
  cashier: string | null;
  openingAmount: string;
  openedAt: string | null;
  closedAt: string | null;
  byMethod: { method: string; payments: number; total: string }[];
  /** Opening + cash sales + cash in − cash out. */
  expectedCash: string;
  countedCash: string | null;
  /** Counted − expected; negative means missing cash. */
  difference: string | null;
  notes: string | null;
  movements?: { type: 'IN' | 'OUT'; amount: string; reason: string; at: string | null }[];
  sales?: {
    orderId: string;
    method: string;
    amount: string;
    reference: string | null;
    at: string | null;
  }[];
};
/** Registered customer found by GET /admin/customers. */
export type CustomerMatch = {
  id: string;
  email: string;
  name: string | null;
  documentType: string | null;
  documentNumber: string | null;
  phone: string | null;
};
export type OrderNotification = {
  id: string;
  /** ORDER_CREATED, PAYMENT_CONFIRMED, INVOICE_AVAILABLE, ORDER_SHIPPED, PICKUP_REMINDER or ORDER_DELIVERED. */
  type: string;
  reference: string | null;
  recipient: string;
  /** PENDING, SENDING, SENT or FAILED. */
  status: string;
  attempts: number;
  lastError: string | null;
  /** Next automatic retry; null after the last one (manual resend only). */
  nextAttemptAt: string | null;
  sentAt: string | null;
  createdAt: string | null;
};
export type User = {
  id: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  roles: string[];
  permissions?: string[];
  /** Temporary password from the superadmin: nothing else is allowed until it is changed. */
  mustChangePassword?: boolean;
};
/** Account as the superadmin sees it (users:manage). */
export type StaffAccount = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  /** SUPERADMIN, ADMIN or CUSTOMER. */
  role: string;
  /** ACTIVE, PENDING (created, not validated yet) or SUSPENDED. */
  status: string;
  documentType: string | null;
  documentNumber: string | null;
  phone: string | null;
  mustChangePassword: boolean;
  createdBy: string | null;
  validatedBy: string | null;
  validatedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string | null;
  /** Effective staff permissions (empty for customers). */
  permissions?: string[];
  /** True when the superadmin chose this admin's permissions instead of the standard set. */
  customPermissions?: boolean;
  /** Pending "Eliminar mi cuenta" request, waiting for the superadmin. */
  deletionRequestedAt?: string | null;
  deletionReason?: string | null;
};
/** Roles the superadmin can give from the panel. */
export type AccountRole = 'CUSTOMER' | 'ADMIN' | 'SELLER' | 'SUPERADMIN';
export type NewAdmin = {
  /** Who is being registered: a customer, an admin (with chosen modules) or a superadmin. */
  role: AccountRole;
  /** Only for an admin; null keeps the standard modules. */
  permissions: string[] | null;
  email: string;
  firstName: string;
  lastName: string;
  documentType: 'DNI' | 'CE' | 'PASAPORTE';
  documentNumber: string;
  phone: string;
};
/** The temporary password is only returned once, when it is created. */
export type IssuedPassword = { user: StaffAccount; temporaryPassword: string };
export type AuditEntry = {
  id: number;
  userId: string;
  email: string;
  name: string | null;
  role: string;
  action: string;
  method: string;
  path: string;
  status: number;
  ok: boolean;
  ip: string | null;
  at: string | null;
};
export type InternalUse = {
  id: string;
  productId: string;
  sku: string;
  name: string;
  quantity: number;
  reason: string;
  /** Value at the last purchase cost; null when the product was never purchased. */
  costValue: string | null;
  createdBy: string | null;
  createdAt: string | null;
};
export type DocumentType = 'DNI' | 'CE' | 'RUC' | 'PASAPORTE';
export type Profile = {
  email: string;
  firstName: string | null;
  lastName: string | null;
  documentType: DocumentType | null;
  documentNumber: string | null;
  phone: string | null;
  /** Accepted to be contacted by SMS and WhatsApp (sign-up box); can be withdrawn in the profile. */
  contactConsent?: boolean;
  /** Last boleta ("03") and factura ("01") data used to buy: the checkout's defaults. */
  billing?: Partial<Record<'01' | '03', Billing>> | null;
  /** Who picked up the last purchase: the checkout's default for "Quién retira". */
  pickupContact?: {
    contactName: string;
    contactPhone: string;
    recipientDocument: string | null;
  } | null;
  /** When the customer asked to delete the account; the superadmin still has to approve it. */
  deletionRequestedAt?: string | null;
};
/** What the customer can edit in "Información de tu perfil". */
export type ProfileInput = {
  firstName: string;
  lastName: string;
  phone: string | null;
  documentType: 'DNI' | 'CE' | 'PASAPORTE' | null;
  documentNumber: string | null;
  contactConsent?: boolean;
};
export type SignUp = {
  /** The whole name typed in the single "Nombre" field; sign-up does not ask for surnames. */
  firstName: string;
  lastName?: string;
  phone: string;
  email: string;
  password: string;
  contactConsent: boolean;
  termsAccepted: boolean;
};
export type CartLine = { product: Product; quantity: number };

/** Entities returned as-is by supplier-service. */
/** A sheet of the virtual Libro de Reclamaciones, as the consumer fills it in. */
export type ComplaintInput = {
  type: 'RECLAMO' | 'QUEJA';
  consumerName: string;
  documentType: 'DNI' | 'CE' | 'PASAPORTE' | 'RUC';
  documentNumber: string;
  address: string;
  phone: string;
  email: string;
  guardianName?: string;
  itemType: 'PRODUCTO' | 'SERVICIO';
  itemDescription: string;
  amount?: string;
  orderReference?: string;
  detail: string;
  consumerRequest: string;
  accepted: boolean;
};

/** Who sells and answers: legal name, RUC and fiscal address (the SUNAT_* settings). */
export type Provider = { legalName: string; ruc: string; address: string };
export type Complaint = Omit<ComplaintInput, 'accepted' | 'amount'> & {
  provider?: Provider;
  id: string;
  code: string;
  amount: string | null;
  status: 'PENDING' | 'ANSWERED';
  response: string | null;
  respondedAt: string | null;
  dueOn: string;
  createdAt: string;
};

export type Supplier = {
  id: string;
  name: string;
  feedUrl: string;
  active: boolean;
  minIntervalMinutes: number;
};
/** Reference prices (soles, IGV included) and the selling price they suggest. */
export type PriceSuggestion = {
  productId: string;
  sku: string;
  name: string;
  category: string | null;
  active: boolean;
  currentPrice: string;
  referencePrice: string;
  referenceSource: string;
  checkedAt: string | null;
  references: { source: string; price: string; status: PriceReferenceStatus }[];
  categoryMargin: string | null;
  currentMargin: string;
  suggestedPrice: string | null;
  /** UP / DOWN: a change to review · OK: already at the suggestion · REVIEWED: approved or ignored for this cost. */
  status: 'UP' | 'DOWN' | 'OK' | 'REVIEWED' | 'NO_MARGIN';
};
export type PriceReferenceStatus = 'PENDING' | 'OK' | 'MANUAL' | 'ERROR' | 'SUPPLIER';
export type PriceSource = {
  id: string;
  name: string;
  host: string;
  active: boolean;
  links: number;
};
export type PriceReference = {
  id: string;
  productId: string;
  product: string;
  sku: string;
  sourceId: string;
  source: string;
  sourceActive: boolean;
  /** Price that arrives with a supplier CSV sync: not read from a website nor typed by hand. */
  fromSupplier: boolean;
  url: string;
  price: string | null;
  status: PriceReferenceStatus;
  error: string | null;
  checkedAt: string | null;
};
export type CategoryMargin = { categoryId: string; category: string; margin: string | null };
export type SupplierJob = {
  id: string;
  supplier: Supplier;
  startedAt: string | null;
  finishedAt: string | null;
  status: string;
  imported: number;
};
export type SupplierHistory = {
  id: string;
  occurredAt: string;
  level: string;
  message: string | null;
};

/** InvoiceService.View from invoice-service. */
export type Invoice = {
  id: string;
  orderId: string;
  type: string;
  serialNumber: string;
  status: string;
  error: string | null;
  sunatCode: string | null;
  sunatDescription: string | null;
  customerDocumentType?: string;
  customerDocumentNumber?: string;
  customerName?: string;
  referencedSerialNumber?: string | null;
  /** Reason of a credit (catalog 09) or debit (catalog 10) note. */
  noteCode?: string | null;
  noteReason?: string | null;
  taxRate?: string;
  taxableAmount?: string;
  taxAmount?: string;
  total?: string;
  createdAt?: string | null;
  lines?: InvoiceLine[];
  /** The endpoint is SUNAT's test service: accepted documents are tests. */
  test?: boolean;
  hasCdr?: boolean;
  /** Last day (YYYY-MM-DD, Lima) to send a draft to SUNAT; null when no limit is configured. */
  sendDeadline?: string | null;
  /** Voiding requests: RA (voided notice) or RC (daily summary), processed by ticket. */
  voids?: {
    id: string;
    kind: 'RA' | 'RC';
    identifier: string;
    reason: string;
    ticket: string | null;
    status: 'SENT' | 'ACCEPTED' | 'REJECTED' | 'FAILED';
    responseCode: string | null;
    description: string | null;
    createdAt: string | null;
  }[];
  /** Every submission or reconciliation with SUNAT, oldest first. */
  attempts?: {
    action: 'SUBMIT' | 'RECONCILE';
    result: string;
    sunatCode: string | null;
    message: string | null;
    actor: string | null;
    at: string | null;
  }[];
};
/** GET /orders/{id}/invoices: what the customer can download. */
export type OrderInvoice = {
  id: string;
  type: string;
  serialNumber: string;
  status: string;
  referencedSerialNumber: string | null;
  total: string;
  createdAt: string | null;
  /** Accepted by SUNAT's test service: printed as a test document without tax value. */
  test: boolean;
  hasCdr: boolean;
};
/** Line stored with the document; XML and printed copy read these amounts. */
export type InvoiceLine = {
  lineNumber: number;
  productId: string | null;
  sku: string | null;
  description: string;
  /** NIU goods, ZZ services (delivery, interest, adjustments). */
  unitCode: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  taxableAmount: string;
  taxAmount: string;
};
/** Series configured on the platform; `nextNumber` is the serial the next document gets. */
export type InvoiceSeries = {
  id: number;
  type: string;
  series: string;
  lastNumber: number;
  nextNumber: string;
  active: boolean;
};
export type InvoiceCustomer = {
  customerDocumentType: string;
  customerDocumentNumber: string;
  customerName: string;
};

/** "Historial": a product the customer opened and when they last saw it. */
export type HistoryEntry = { viewedAt: string; product: Product };
/** Product reference shown next to a question or review. */
export type ProductRef = { id: string; name: string; imageUrl: string | null };
export type QuestionStatus = 'PENDING' | 'ANSWERED' | 'HIDDEN';
/** A question as its author (and the staff) sees it. */
export type ProductQuestion = {
  id: string;
  question: string;
  status: QuestionStatus;
  answer: string | null;
  askedAt: string;
  answeredAt: string | null;
  product: ProductRef;
  /** Staff only. */
  customer?: { email: string; name: string | null };
};
/** An answered question on the public product page. */
export type PublicQuestion = Pick<ProductQuestion, 'id' | 'question' | 'answer' | 'askedAt'> & {
  answeredAt: string;
};
export type PublicReview = {
  id: string;
  rating: number;
  comment: string | null;
  /** First given name only. */
  author: string;
  createdAt: string;
  edited: boolean;
};
export type ReviewSummary = {
  average: number | null;
  count: number;
  /** Reviews per number of stars, keys "5" to "1". */
  distribution: Record<'1' | '2' | '3' | '4' | '5', number>;
  reviews: PublicReview[];
};
/** A review as its author (and the staff) sees it. */
export type ProductReview = {
  id: string;
  rating: number;
  comment: string | null;
  hidden: boolean;
  createdAt: string;
  updatedAt: string;
  product: ProductRef;
  customer?: { email: string; name: string | null };
};
/** "Opiniones": products bought and not reviewed yet, and the customer's reviews. */
export type MyReviews = {
  pending: { purchasedAt: string; product: Product }[];
  reviews: ProductReview[];
};
