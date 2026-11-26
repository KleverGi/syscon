<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class Permission
{
    /** "permission:a,b" deja pasar a quien tenga cualquiera de ellos. */
    public function handle(Request $request, Closure $next, string ...$permissions)
    {
        abort_if($request->user()?->must_change_password, 403, 'Debes cambiar tu contraseña temporal antes de continuar');
        abort_unless(array_intersect($permissions, $request->user()?->permissions() ?? []) !== [], 403, 'Acceso denegado');

        return $next($request);
    }
}
