<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Foundation\Auth\User as Authenticatable;

class User extends Authenticatable
{
    use HasUuids;

    /**
     * Operación diaria del administrador: catálogo, pedidos, pagos y comprobantes SUNAT. La caja va con
     * la venta directa (solo sirve para cobrar en mostrador), así que no está entre los estándar.
     */
    public const ADMIN_PERMISSIONS = ['catalog:write', 'orders:manage', 'payments:confirm', 'invoices:submit'];

    /** Además de lo del admin: venta directa, proveedores, reportes, compras/uso interno, usuarios y bitácora. */
    public const SUPERADMIN_PERMISSIONS = [...self::ADMIN_PERMISSIONS, 'cash:manage', 'sales:create', 'suppliers:manage', 'reports:view', 'inventory:manage', 'users:manage', 'audit:view'];

    public const STAFF_ROLES = ['SUPERADMIN', 'ADMIN', 'SELLER'];

    /** Ven toda la tienda como un cliente, pero no compran, no pagan, no preguntan ni opinan. */
    public const STORE_PREVIEW_ROLES = ['SUPERADMIN', 'ADMIN'];

    /**
     * Vendedor de tienda física: por defecto los módulos para vender y cobrar en mostrador (venta
     * directa con su caja y la boleta o factura) y los pedidos, porque es quien entrega en la oficina
     * las compras con retiro y alista los envíos. El superadmin puede cambiarlos, como los de un admin.
     */
    public const SELLER_PERMISSIONS = ['orders:manage', 'cash:manage', 'invoices:submit', 'sales:create'];

    /**
     * Lo que cada tarea necesita para hacerse completa. Vender en la tienda física (venta directa)
     * exige la caja abierta y emitir la boleta o factura al cobrar.
     */
    public const PERMISSION_REQUIRES = ['sales:create' => ['cash:manage', 'invoices:submit']];

    /**
     * Lo que el superadmin puede dar a un administrador: todo menos gestionar usuarios, para que
     * nadie por debajo pueda darse más permisos a sí mismo.
     */
    public const GRANTABLE_PERMISSIONS = ['catalog:write', 'orders:manage', 'payments:confirm', 'cash:manage', 'invoices:submit',
        'sales:create', 'suppliers:manage', 'reports:view', 'inventory:manage', 'audit:view'];

    protected $guarded = [];

    protected $hidden = ['password'];

    protected function casts(): array
    {
        return ['password' => 'hashed', 'must_change_password' => 'boolean', 'permissions' => 'array', 'billing_defaults' => 'array', 'pickup_contact' => 'array'];
    }

    public function isStaff(): bool
    {
        return in_array($this->role, self::STAFF_ROLES, true);
    }

    /** Sin permisos mientras la cuenta no esté activa o tenga una contraseña temporal pendiente de cambio. */
    public function permissions(): array
    {
        if (($this->status ?? 'ACTIVE') !== 'ACTIVE' || $this->must_change_password) {
            return [];
        }

        return match ($this->role) {
            'SUPERADMIN' => self::SUPERADMIN_PERMISSIONS,
            'ADMIN', 'SELLER' => self::staffPermissions($this->role, $this->getAttribute('permissions')),
            default => [],
        };
    }

    /**
     * Módulos de un administrador o un vendedor: los que eligió el superadmin (solo asignables, con lo
     * que sus tareas necesitan) o, si no eligió, los de su rol por defecto.
     */
    public static function staffPermissions(string $role, mixed $chosen): array
    {
        if (is_string($chosen)) {
            $chosen = json_decode($chosen, true);
        }
        if (is_array($chosen)) {
            return self::withRequirements($chosen);
        }

        return $role === 'SELLER' ? self::SELLER_PERMISSIONS : self::ADMIN_PERMISSIONS;
    }

    /** Permisos elegidos por el superadmin (solo los asignables) o, si no eligió, los estándar. */
    public static function adminPermissions(mixed $chosen): array
    {
        if (is_string($chosen)) {
            $chosen = json_decode($chosen, true);
        }

        return is_array($chosen)
            ? self::withRequirements($chosen)
            : self::ADMIN_PERMISSIONS;
    }

    /** Los permisos elegidos (solo asignables) más lo que sus tareas necesitan, en orden fijo. */
    public static function withRequirements(array $chosen): array
    {
        foreach (self::PERMISSION_REQUIRES as $task => $needs) {
            if (in_array($task, $chosen, true)) {
                $chosen = array_merge($chosen, $needs);
            }
        }

        return array_values(array_intersect(self::GRANTABLE_PERMISSIONS, $chosen));
    }
}
