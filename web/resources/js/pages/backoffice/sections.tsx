import type { ReactElement } from 'react';
import { permissions, type Permission } from '../../lib/auth';
import { ActivityAdmin } from './ActivityAdmin';
import { BillingAdmin } from './BillingAdmin';
import { CashRegister } from './CashRegister';
import { ComplaintsAdmin } from './ComplaintsAdmin';
import { ProductFeedbackAdmin } from './ProductFeedbackAdmin';
import { Dashboard } from './Dashboard';
import { DirectSale } from './DirectSale';
import { InternalUseAdmin } from './InternalUseAdmin';
import { InventoryAdmin } from './InventoryAdmin';
import { OrdersAdmin } from './OrdersAdmin';
import { PaymentsAdmin } from './PaymentsAdmin';
import { PricingAdmin } from './PricingAdmin';
import { ProductBulkAdmin } from './ProductBulkAdmin';
import { ProductsAdmin } from './ProductsAdmin';
import { ReportsAdmin } from './ReportsAdmin';
import { SalesReport } from './SalesReport';
import { TaxonomyAdmin } from './TaxonomyAdmin';
import { UsersAdmin } from './UsersAdmin';

type Section = {
  path: string;
  label: string;
  group: string;
  description: string;
  permission?: Permission;
  element: ReactElement;
  /** Secondary tools stay routable under their parent menu entry. */
  parent?: string;
};

/** Only sections backed by existing APIs are listed; see docs/API-NECESARIAS.md. */
export const sections: Section[] = [
  {
    path: '',
    label: 'Panel',
    group: 'General',
    description: 'Resumen de las áreas habilitadas para tu cuenta.',
    element: <Dashboard />,
  },
  {
    path: 'productos',
    description: 'Mantener productos, precios, publicación y clasificación del catálogo.',
    label: 'Productos',
    group: 'Catálogo',
    permission: permissions.catalogWrite,
    element: <ProductsAdmin />,
  },
  {
    path: 'carga-masiva',
    description: 'Importar y exportar información de productos.',
    label: 'Importar / exportar',
    parent: 'productos',
    group: 'Catálogo',
    permission: permissions.catalogWrite,
    element: <ProductBulkAdmin />,
  },
  {
    path: 'categorias',
    description: 'Organizar las categorías y marcas de los productos.',
    parent: 'productos',
    label: 'Categorías y marcas',
    group: 'Catálogo',
    permission: permissions.catalogWrite,
    element: <TaxonomyAdmin />,
  },
  {
    path: 'preguntas-opiniones',
    description:
      'Responder las preguntas de los clientes y moderar las opiniones de los productos.',
    label: 'Preguntas y opiniones',
    group: 'Catálogo',
    permission: permissions.catalogWrite,
    element: <ProductFeedbackAdmin />,
  },
  {
    path: 'precios',
    description: 'Comparar precios con las webs de otras empresas y aprobar los ajustes sugeridos.',
    label: 'Precios de referencia',
    group: 'Catálogo',
    permission: permissions.catalogWrite,
    element: <PricingAdmin />,
  },
  // "Proveedores" (supplier feeds) is hidden for now at the owner's request. Its page,
  // SuppliersAdmin.tsx, stays in the code: add this entry back to show it again.
  // {
  //   path: 'proveedores',
  //   description: 'Gestionar proveedores y consultar sus actualizaciones.',
  //   label: 'Proveedores',
  //   group: 'Catálogo',
  //   permission: permissions.suppliersManage,
  //   element: <SuppliersAdmin />,
  // },
  {
    path: 'existencias',
    description: 'Consultar stock físico, reservado y disponible de los productos.',
    label: 'Existencias',
    group: 'Inventario',
    permission: permissions.catalogWrite,
    element: <InventoryAdmin />,
  },
  {
    path: 'uso-interno',
    description: 'Registrar salidas de productos destinados al uso de la empresa.',
    label: 'Retiros para uso interno',
    group: 'Inventario',
    permission: permissions.inventoryManage,
    element: <InternalUseAdmin />,
  },
  {
    path: 'pedidos',
    description:
      'Pedidos en general: envíos por agencia, recojo en oficina y ventas en el local, con su pago y comprobante.',
    label: 'Pedidos',
    group: 'Ventas',
    permission: permissions.ordersManage,
    element: <OrdersAdmin />,
  },
  {
    path: 'venta-directa',
    description: 'Registrar una venta en mostrador y su cobro desde una caja abierta.',
    label: 'Venta directa',
    group: 'Ventas',
    permission: permissions.salesCreate,
    element: <DirectSale />,
  },
  {
    path: 'caja',
    description: 'Abrir caja, registrar movimientos y efectuar el cierre y arqueo.',
    label: 'Caja',
    group: 'Ventas',
    permission: permissions.cashManage,
    element: <CashRegister />,
  },
  {
    path: 'pagos',
    description: 'Consultar los pagos de Mercado Pago y los cobros de las ventas en el local.',
    label: 'Pagos',
    group: 'Ventas',
    permission: permissions.paymentsConfirm,
    element: <PaymentsAdmin />,
  },
  {
    path: 'reclamaciones',
    description: 'Atender las hojas del Libro de Reclamaciones dentro del plazo legal.',
    label: 'Libro de Reclamaciones',
    group: 'Ventas',
    permission: permissions.ordersManage,
    element: <ComplaintsAdmin />,
  },
  {
    path: 'facturacion',
    description:
      'Preparar y consultar comprobantes. Incluye configuración de series y solicitudes de anulación según el estado del documento.',
    label: 'Comprobantes',
    group: 'Facturación',
    permission: permissions.invoicesSubmit,
    element: <BillingAdmin />,
  },
  {
    path: 'reportes/ventas',
    description: 'Consultar ventas, pagos y diferencias de conciliación.',
    label: 'Ventas y conciliación',
    group: 'Reportes',
    permission: permissions.reportsView,
    element: <SalesReport />,
  },
  {
    path: 'reportes',
    description:
      'Consultar disponibilidad y valor a precio de venta de los productos publicados; no es el reporte financiero.',
    label: 'Resumen del catálogo',
    group: 'Reportes',
    permission: permissions.reportsView,
    element: <ReportsAdmin />,
  },
  {
    path: 'usuarios',
    description:
      'Registrar usuarios, darles rol (cliente o administrador) y elegir los módulos de cada administrador.',
    label: 'Usuarios',
    group: 'Seguridad',
    permission: permissions.usersManage,
    element: <UsersAdmin />,
  },
  {
    path: 'actividad',
    description: 'Consultar el historial de acciones del personal.',
    label: 'Actividad del personal',
    group: 'Seguridad',
    permission: permissions.auditView,
    element: <ActivityAdmin />,
  },
];
