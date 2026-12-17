<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;

/**
 * Operaciones propias del cliente (comprar, pagar, tarjetas guardadas, preguntas y opiniones).
 * El superadministrador y el administrador ven la tienda igual que los clientes, pero no las
 * realizan: la tienda les muestra un aviso y aquí se rechaza cualquier intento directo.
 */
class CustomerOperation
{
    public function handle(Request $request, Closure $next)
    {
        $role = $request->user()?->role;
        abort_if(in_array($role, User::STORE_PREVIEW_ROLES, true), 403, $role === 'SUPERADMIN'
            ? 'Una cuenta de superadministrador no realiza operaciones de cliente en la tienda'
            : 'Una cuenta de administrador no realiza operaciones de cliente en la tienda');

        return $next($request);
    }
}
