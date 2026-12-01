<?php

namespace App\Modules\Users;

use App\Models\User;
use App\Modules\Orders\OrderService;
use App\Support\Api;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

/**
 * Usuarios, solo para el superadmin (users:manage). Reglas de seguridad:
 * - Hay un solo superadministrador: no se crea ni se asciende otro desde aquí (solo por consola,
 *   `users:superadmin`, que traspasa el puesto) y el superadmin no se modifica desde el panel.
 * - El superadmin registra a una persona como cliente o administrador. Toda cuenta registrada aquí
 *   recibe una contraseña temporal que se muestra una sola vez y que debe cambiar en su primer
 *   ingreso. No hay paso de validación: la cuenta queda activa al registrarla. Una cuenta antigua
 *   aún PENDING se activa con validate (en el panel, el interruptor "Activa").
 * - A un administrador se le eligen los módulos que puede usar (permisos); sin elección tiene los estándar.
 * - A un cliente de la tienda no se le dan roles ni permisos: el personal se registra como tal. Un
 *   administrador sí puede pasar a cliente, y eso cierra sus sesiones. Nunca se cambia la propia cuenta.
 * - Suspender o resetear la contraseña revoca de inmediato todas las sesiones de la cuenta; solo
 *   se aplica a administradores.
 */
class UserController
{
    public function index(Request $r)
    {
        // STAFF: everyone who works in the panel (superadmin and admins), apart from the store's customers.
        $data = $r->validate(['role' => 'nullable|in:SUPERADMIN,ADMIN,SELLER,CUSTOMER,STAFF', 'status' => 'nullable|in:ACTIVE,PENDING,SUSPENDED,DELETED', 'q' => 'nullable|string|max:100',
            'deletion' => 'nullable|in:requested',
            'page' => 'nullable|integer|min:1', 'perPage' => 'nullable|integer|min:1|max:100']);
        $query = DB::table('users')->whereIn('role', ['SUPERADMIN', 'ADMIN', 'SELLER', 'CUSTOMER']);
        // How many people each list has, for its tab.
        $counts = ['staff' => (clone $query)->whereIn('role', User::STAFF_ROLES)->count(),
            'customers' => (clone $query)->where('role', 'CUSTOMER')->count()];
        if (($data['role'] ?? null) === 'STAFF') {
            $query->whereIn('role', User::STAFF_ROLES);
        } elseif (! empty($data['role'])) {
            $query->where('role', $data['role']);
        }
        if (! empty($data['status'])) {
            $query->where('status', $data['status']);
        }
        if (($data['deletion'] ?? null) === 'requested') {
            $query->whereNotNull('deletion_requested_at');
        }
        if (! empty($data['q'])) {
            $like = '%'.strtolower(trim($data['q'])).'%';
            $query->where(fn ($q) => $q->whereRaw('LOWER(email) LIKE ?', [$like])->orWhereRaw('LOWER(first_name) LIKE ?', [$like])->orWhereRaw('LOWER(last_name) LIKE ?', [$like]));
        }
        $perPage = (int) ($data['perPage'] ?? 20);
        $page = (int) ($data['page'] ?? 1);
        $total = (clone $query)->count();
        // El personal primero, luego los clientes; dentro de cada grupo, lo más reciente arriba.
        // Las solicitudes de eliminación pendientes van primero: esperan una respuesta.
        $items = $query->orderByRaw('CASE WHEN deletion_requested_at IS NULL THEN 1 ELSE 0 END')->orderByRaw("CASE role WHEN 'SUPERADMIN' THEN 0 WHEN 'ADMIN' THEN 1 WHEN 'SELLER' THEN 2 ELSE 3 END")->orderByDesc('created_at')
            ->forPage($page, $perPage)->get()->map(fn ($u) => self::view($u))->all();

        return Api::ok('Usuarios', ['items' => $items, 'page' => $page, 'perPage' => $perPage, 'total' => $total, 'counts' => $counts]);
    }

    public function store(Request $r)
    {
        $data = $r->validate([
            'email' => 'required|email|max:255', 'firstName' => 'required|string|max:80', 'lastName' => 'required|string|max:80',
            'documentType' => 'required|in:DNI,CE,PASAPORTE', 'documentNumber' => 'required|string|max:15', 'phone' => ['required', 'regex:/^9\d{8}$/'],
            // Sin rol, como antes: un administrador. El superadmin es uno solo: no se crea aquí.
            'role' => 'sometimes|in:CUSTOMER,ADMIN,SELLER',
        ] + self::permissionRules());
        abort_if($data['documentType'] === 'DNI' && ! preg_match('/^\d{8}$/', trim($data['documentNumber'])), 422, 'El DNI tiene 8 dígitos');
        $role = $data['role'] ?? 'ADMIN';
        $email = strtolower(trim($data['email']));
        abort_if(DB::table('users')->where('email', $email)->exists(), 409, 'Correo ya registrado');
        $temporary = self::temporaryPassword();
        $staff = $role !== 'CUSTOMER';
        // No separate validation step: the account is active as soon as the superadmin registers it.
        $user = User::create(['email' => $email, 'password' => $temporary, 'role' => $role, 'status' => 'ACTIVE', 'must_change_password' => true,
            'validated_by' => $staff ? $r->user()->id : null, 'validated_at' => $staff ? now() : null,
            'first_name' => trim($data['firstName']), 'last_name' => trim($data['lastName']), 'document_type' => $data['documentType'],
            'document_number' => trim($data['documentNumber']), 'phone' => $data['phone'], 'created_by' => $r->user()->id,
            // The model casts permissions to JSON itself: it gets the array.
            'permissions' => $role !== 'CUSTOMER' && ! empty($data['permissions']) ? User::adminPermissions($data['permissions']) : null]);
        $message = match ($role) { 'CUSTOMER' => 'Cliente registrado', 'SELLER' => 'Vendedor registrado', default => 'Administrador registrado' };

        return Api::ok($message, ['user' => self::view(DB::table('users')->where('id', $user->id)->first()), 'temporaryPassword' => $temporary], 201);
    }

    /** Validación: el superadmin revisó la identidad del admin y habilita su cuenta. */
    public function validateAccount(Request $r, string $id)
    {
        return $this->change($r, $id, function (object $u) use ($r) {
            abort_unless($u->status === 'PENDING', 409, 'La cuenta no está pendiente de validación');

            return ['status' => 'ACTIVE', 'validated_by' => $r->user()->id, 'validated_at' => now()];
        }, 'Cuenta validada');
    }

    public function suspend(Request $r, string $id)
    {
        return $this->change($r, $id, function (object $u) {
            abort_if($u->status === 'SUSPENDED', 409, 'La cuenta ya está suspendida');

            return ['status' => 'SUSPENDED'];
        }, 'Cuenta suspendida', true);
    }

    public function reactivate(Request $r, string $id)
    {
        return $this->change($r, $id, function (object $u) {
            abort_unless($u->status === 'SUSPENDED', 409, 'La cuenta no está suspendida');

            // Una cuenta que nunca se validó vuelve a quedar pendiente, no activa.
            return ['status' => $u->validated_at ? 'ACTIVE' : 'PENDING'];
        }, 'Cuenta reactivada');
    }

    public function resetPassword(Request $r, string $id)
    {
        $temporary = self::temporaryPassword();
        $reply = $this->change($r, $id, fn () => ['password' => Hash::make($temporary), 'must_change_password' => true], 'Contraseña temporal generada', true);

        return Api::ok('Contraseña temporal generada', ['user' => $reply->getData(true)['data'], 'temporaryPassword' => $temporary]);
    }

    /**
     * Rol de una cuenta: cliente o administrador (con los módulos elegidos o los estándar). El
     * superadmin es uno solo y no se cambia desde aquí; tampoco la propia cuenta. Pasar a cliente
     * cierra sus sesiones al instante.
     */
    public function role(Request $r, string $id)
    {
        $data = $r->validate(['role' => 'required|in:CUSTOMER,ADMIN,SELLER'] + self::permissionRules());

        return DB::transaction(function () use ($r, $id, $data) {
            $u = DB::table('users')->where('id', $id)->lockForUpdate()->first();
            abort_unless($u, 404, 'Usuario no encontrado');
            abort_if($u->id === $r->user()->id, 409, 'No puedes modificar tu propia cuenta');
            abort_unless(in_array($u->role, ['ADMIN', 'SELLER', 'CUSTOMER'], true), 403, 'El superadministrador no se modifica desde aquí');
            // A store customer gets no role nor permissions: staff accounts are registered as such.
            abort_if($u->role === 'CUSTOMER', 403, 'A un cliente de la tienda no se le dan roles ni permisos');
            abort_if($u->status === 'DELETED', 409, 'La cuenta fue eliminada');
            abort_if($u->role === $data['role'], 409, match ($data['role']) {
                'ADMIN' => 'La cuenta ya es de administrador', 'SELLER' => 'La cuenta ya es de vendedor', default => 'La cuenta ya es de cliente',
            });
            DB::table('users')->where('id', $id)->update(['role' => $data['role'],
                'permissions' => $data['role'] !== 'CUSTOMER' ? self::chosenPermissions($data) : null, 'updated_at' => now()]);
            // Another role means other modules: its sessions start again with the new ones.
            DB::table('refresh_tokens')->where('user_id', $id)->update(['revoked' => true]);
            $message = match ($data['role']) {
                'ADMIN' => 'Ahora es administrador', 'SELLER' => 'Ahora es vendedor de tienda física', default => 'Ahora es cliente',
            };

            return Api::ok($message, self::view(DB::table('users')->where('id', $id)->first()));
        });
    }

    /** Módulos que el superadmin puede asignar a un administrador; ninguno elegido = los estándar. */
    private static function permissionRules(): array
    {
        return ['permissions' => 'nullable|array|min:1', 'permissions.*' => 'string|in:'.implode(',', User::GRANTABLE_PERMISSIONS)];
    }

    private static function chosenPermissions(array $data): ?string
    {
        return empty($data['permissions']) ? null : json_encode(User::adminPermissions($data['permissions']));
    }

    /**
     * Datos de un administrador (solo el superadmin, nunca su propia cuenta). El correo sigue siendo
     * único; si cambia, se cierran sus sesiones para que ingrese con el nuevo.
     */
    public function update(Request $r, string $id)
    {
        // Obligatorios: nombres, apellidos, documento y celular. El correo es opcional: vacío conserva el actual.
        $data = $r->validate([
            'email' => 'nullable|email|max:255', 'firstName' => 'required|string|max:80', 'lastName' => 'required|string|max:80',
            'documentType' => 'required|in:DNI,CE,PASAPORTE', 'documentNumber' => 'required|string|max:15', 'phone' => ['required', 'regex:/^9\d{8}$/'],
        ]);
        abort_if($data['documentType'] === 'DNI' && ! preg_match('/^\d{8}$/', trim($data['documentNumber'])), 422, 'El DNI tiene 8 dígitos');
        $email = isset($data['email']) && trim($data['email']) !== '' ? strtolower(trim($data['email'])) : DB::table('users')->where('id', $id)->value('email');
        $changed = false;
        $reply = $this->change($r, $id, function (object $u) use ($data, $email, &$changed) {
            abort_if(DB::table('users')->where('email', $email)->where('id', '!=', $u->id)->exists(), 409, 'Correo ya registrado');
            $changed = $u->email !== $email;

            return ['email' => $email, 'first_name' => trim($data['firstName']), 'last_name' => trim($data['lastName']),
                'document_type' => $data['documentType'], 'document_number' => strtoupper(trim($data['documentNumber'])), 'phone' => $data['phone']];
        }, 'Datos actualizados');
        if ($changed) {
            DB::table('refresh_tokens')->where('user_id', $id)->update(['revoked' => true]);
        }

        return $reply;
    }

    /** Permisos de un administrador: los que elija el superadmin (sin gestionar usuarios) o los estándar. */
    public function permissions(Request $r, string $id)
    {
        $data = $r->validate([
            'default' => 'sometimes|boolean',
            'permissions' => 'required_unless:default,true|array|min:1',
            'permissions.*' => 'string|in:'.implode(',', User::GRANTABLE_PERMISSIONS),
        ], ['permissions.min' => 'Elige al menos un permiso.', 'permissions.*.in' => 'Ese permiso no se puede asignar.']);
        $chosen = ($data['default'] ?? false) ? null : json_encode(User::adminPermissions($data['permissions']));

        // Solo un administrador tiene módulos elegidos: un superadmin los tiene todos.
        return $this->change($r, $id, function (object $u) use ($chosen) {
            abort_unless(in_array($u->role, ['ADMIN', 'SELLER'], true), 403, 'Solo se eligen módulos de un administrador o un vendedor');

            return ['permissions' => $chosen];
        }, 'Permisos actualizados');
    }

    /**
     * Aprueba la solicitud del titular: la cuenta se anonimiza (sin nombre, correo, celular ni
     * documento) y no vuelve a ingresar. Los pedidos y comprobantes conservan su propia copia de los
     * datos de facturación, que la SUNAT exige guardar. No se aprueba con pedidos en curso.
     */
    public function approveDeletion(Request $r, string $id)
    {
        return DB::transaction(function () use ($r, $id) {
            $u = $this->deletionRequest($r, $id);
            abort_if(DB::table('orders')->where('customer_id', $id)->whereIn('status', ['PAYMENT_REVIEW', 'PAID', 'PROCESSING', 'SHIPPED'])->exists(),
                409, 'Tiene pedidos en curso: apruébala cuando se entreguen o se cancelen');
            DB::table('users')->where('id', $id)->update(['email' => 'eliminada-'.$id.'@syscon.invalid', 'password' => Hash::make(bin2hex(random_bytes(32))),
                'first_name' => 'Cuenta eliminada', 'last_name' => null, 'phone' => null, 'document_type' => null, 'document_number' => null,
                'google_sub' => null, 'role' => 'CUSTOMER', 'permissions' => null, 'status' => 'DELETED', 'must_change_password' => false,
                'billing_defaults' => null, 'pickup_contact' => null, 'deletion_requested_at' => null, 'deletion_reason' => null,
                'contact_consent' => false, 'updated_at' => now()]);
            DB::table('refresh_tokens')->where('user_id', $id)->update(['revoked' => true]);

            return Api::ok('Cuenta eliminada', self::view(DB::table('users')->where('id', $id)->first()));
        });
    }

    /** Rechaza la solicitud: la cuenta sigue igual y el cliente puede volver a pedirlo. */
    public function rejectDeletion(Request $r, string $id)
    {
        return DB::transaction(function () use ($r, $id) {
            $this->deletionRequest($r, $id);
            DB::table('users')->where('id', $id)->update(['deletion_requested_at' => null, 'deletion_reason' => null, 'updated_at' => now()]);

            return Api::ok('Solicitud rechazada', self::view(DB::table('users')->where('id', $id)->first()));
        });
    }

    private function deletionRequest(Request $r, string $id): object
    {
        $u = DB::table('users')->where('id', $id)->lockForUpdate()->first();
        abort_unless($u, 404, 'Usuario no encontrado');
        abort_if($u->id === $r->user()->id, 409, 'No puedes modificar tu propia cuenta');
        abort_if($u->role === 'SUPERADMIN', 403, 'Los superadministradores no se modifican desde aquí');
        abort_unless($u->deletion_requested_at, 409, 'La cuenta no pidió ser eliminada');

        return $u;
    }

    private function change(Request $r, string $id, callable $values, string $message, bool $revoke = false)
    {
        return DB::transaction(function () use ($r, $id, $values, $message, $revoke) {
            $u = DB::table('users')->where('id', $id)->lockForUpdate()->first();
            abort_unless($u, 404, 'Usuario no encontrado');
            abort_if($u->id === $r->user()->id, 409, 'No puedes modificar tu propia cuenta');
            abort_unless(in_array($u->role, ['ADMIN', 'SELLER'], true), 403, 'Solo se gestionan cuentas del personal');
            DB::table('users')->where('id', $id)->update($values($u) + ['updated_at' => now()]);
            if ($revoke) {
                DB::table('refresh_tokens')->where('user_id', $id)->update(['revoked' => true]);
            }

            return Api::ok($message, self::view(DB::table('users')->where('id', $id)->first()));
        });
    }

    /** 16 caracteres con mayúsculas, minúsculas, números y un símbolo; se entrega una sola vez. */
    private static function temporaryPassword(): string
    {
        $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
        $chars = [chr(random_int(65, 90)), chr(random_int(97, 122)), (string) random_int(2, 9), '!@#$%*?'[random_int(0, 6)]];
        while (count($chars) < 16) {
            $chars[] = $alphabet[random_int(0, strlen($alphabet) - 1)];
        }
        shuffle($chars);

        return implode('', $chars);
    }

    public static function view(object $u): array
    {
        $names = DB::table('users')->whereIn('id', array_filter([$u->created_by, $u->validated_by]))->pluck('email', 'id');

        return ['id' => $u->id, 'email' => $u->email, 'firstName' => $u->first_name, 'lastName' => $u->last_name, 'role' => $u->role, 'status' => $u->status,
            'documentType' => $u->document_type, 'documentNumber' => $u->document_number, 'phone' => $u->phone,
            'mustChangePassword' => (bool) $u->must_change_password,
            // Permisos efectivos del personal y si el superadmin los personalizó.
            'permissions' => match ($u->role) {
                'SUPERADMIN' => User::SUPERADMIN_PERMISSIONS,
                'ADMIN', 'SELLER' => User::staffPermissions($u->role, $u->permissions ?? null),
                default => [],
            },
            'customPermissions' => in_array($u->role, ['ADMIN', 'SELLER'], true) && ($u->permissions ?? null) !== null, 'createdBy' => $names[$u->created_by] ?? null, 'validatedBy' => $names[$u->validated_by] ?? null,
            'validatedAt' => OrderService::iso($u->validated_at), 'lastLoginAt' => OrderService::iso($u->last_login_at), 'createdAt' => OrderService::iso($u->created_at),
            'deletionRequestedAt' => OrderService::iso($u->deletion_requested_at ?? null), 'deletionReason' => $u->deletion_reason ?? null];
    }
}
