<?php

namespace App\Modules\Auth;

use App\Models\User;
use App\Support\Api;
use Firebase\JWT\JWT;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

class AuthController
{
    public function register(Request $r)
    {
        $data = $r->validate([
            'email' => 'required|email|max:255', 'password' => 'required|string|min:12|max:128',
            'firstName' => 'nullable|string|max:80', 'lastName' => 'nullable|string|max:80',
            'documentType' => 'nullable|in:DNI,CE,RUC,PASAPORTE', 'documentNumber' => 'nullable|string|max:15',
            'phone' => ['nullable', 'regex:/^9\d{8}$/'],
            'contactConsent' => 'nullable|boolean', 'termsAccepted' => 'nullable|boolean',
        ]);
        $email = strtolower(trim($data['email']));
        abort_if(User::where('email', $email)->exists(), 409, 'Correo ya registrado');
        $user = User::create(['email' => $email, 'password' => $data['password'], 'role' => 'CUSTOMER',
            'first_name' => $data['firstName'] ?? null, 'last_name' => $data['lastName'] ?? null,
            'document_type' => $data['documentType'] ?? null, 'document_number' => $data['documentNumber'] ?? null,
            'phone' => $data['phone'] ?? null, 'contact_consent' => (bool) ($data['contactConsent'] ?? false),
            'terms_accepted_at' => ($data['termsAccepted'] ?? false) ? now() : null]);

        return Api::ok('Usuario creado', $user->id, 201);
    }

    public function login(Request $r)
    {
        // "login" is the e-mail or the mobile number; "email" stays accepted for older clients.
        $data = $r->validate([
            'login' => 'required_without:email|nullable|string|max:255',
            'email' => 'required_without:login|nullable|string|max:255',
            'password' => 'required|string',
        ]);
        $user = self::userForLogin(trim($data['login'] ?? $data['email']), $data['password']);
        abort_unless($user, 401, 'Credenciales inválidas');
        self::ensureCanSignIn($user);

        return Api::ok('Autenticado', DB::transaction(fn () => $this->issue($user)));
    }

    /** Google Identity Services: verifica el ID token con Google y crea el cliente si no existe. */
    public function google(Request $r)
    {
        $data = $r->validate(['credential' => 'required|string|max:4096']);
        $clientId = (string) config('services.google.client_id');
        abort_if($clientId === '', 503, 'Inicio de sesión con Google no configurado');
        try {
            $response = Http::timeout(10)->get('https://oauth2.googleapis.com/tokeninfo', ['id_token' => $data['credential']]);
        } catch (ConnectionException) {
            abort(503, 'Google no está disponible');
        }
        $claims = $response->json();
        abort_unless($response->ok() && is_array($claims)
            && hash_equals($clientId, (string) ($claims['aud'] ?? ''))
            && in_array($claims['iss'] ?? null, ['accounts.google.com', 'https://accounts.google.com'], true)
            && ($claims['email_verified'] ?? null) === 'true' && (int) ($claims['exp'] ?? 0) > time()
            && isset($claims['sub'], $claims['email']), 401, 'Credencial de Google inválida');

        return DB::transaction(function () use ($claims) {
            $email = strtolower(trim($claims['email']));
            $user = User::where('google_sub', $claims['sub'])->lockForUpdate()->first()
                ?? User::where('email', $email)->lockForUpdate()->first();
            $created = ! $user;
            if ($created) {
                // Contraseña aleatoria desconocida: la cuenta solo entra con Google hasta que se defina otra.
                $user = User::create(['email' => $email, 'password' => Str::random(64), 'role' => 'CUSTOMER',
                    'first_name' => $claims['given_name'] ?? null, 'last_name' => $claims['family_name'] ?? null]);
            }
            self::ensureCanSignIn($user);
            if (! $user->google_sub) {
                $user->update(['google_sub' => $claims['sub']]);
            }

            return Api::ok('Autenticado', $this->issue($user) + ['created' => $created]);
        });
    }

    public function refresh(Request $r)
    {
        $data = $r->validate(['refreshToken' => 'required|string|max:256']);

        return DB::transaction(function () use ($data) {
            $token = DB::table('refresh_tokens')->where('token_hash', hash('sha256', $data['refreshToken']))->lockForUpdate()->first();
            abort_unless($token && ! $token->revoked && now()->lt($token->expires_at), 401, 'Refresh token expirado o revocado');
            DB::table('refresh_tokens')->where('id', $token->id)->update(['revoked' => true]);
            $user = User::findOrFail($token->user_id);
            self::ensureCanSignIn($user);

            return Api::ok('Token renovado', $this->issue($user));
        });
    }

    public function logout(Request $r)
    {
        $data = $r->validate(['refreshToken' => 'required|string|max:256']);
        DB::table('refresh_tokens')->where('token_hash', hash('sha256', $data['refreshToken']))->update(['revoked' => true]);

        return Api::ok('Sesión cerrada');
    }

    public function me(Request $r)
    {
        return Api::ok('Usuario', $r->user()->id);
    }

    /**
     * Cambio de contraseña del propio usuario. Obligatorio tras recibir una contraseña temporal;
     * cierra las demás sesiones y devuelve tokens nuevos con los permisos ya habilitados.
     */
    public function password(Request $r)
    {
        $data = $r->validate(['currentPassword' => 'required|string', 'newPassword' => 'required|string|min:12|max:128|different:currentPassword']);
        $user = $r->user();
        abort_unless(Hash::check($data['currentPassword'], $user->password), 422, 'La contraseña actual no es correcta');

        return DB::transaction(function () use ($user, $data) {
            $user->update(['password' => $data['newPassword'], 'must_change_password' => false]);
            DB::table('refresh_tokens')->where('user_id', $user->id)->update(['revoked' => true]);

            return Api::ok('Contraseña actualizada', $this->issue($user->fresh()));
        });
    }

    /**
     * Cuenta cuyo e-mail o celular y contraseña coinciden. El celular no es único: se prueba la
     * contraseña en las cuentas con ese número y solo vale si coincide con exactamente una.
     */
    private static function userForLogin(string $login, string $password): ?User
    {
        $phone = preg_replace('/^(\+?51)(?=9\d{8}$)/', '', preg_replace('/[\s\-()]/', '', $login));
        if (preg_match('/^9\d{8}$/', $phone)) {
            $matches = User::where('phone', $phone)->limit(5)->get()
                ->filter(fn (User $user) => Hash::check($password, $user->password));

            return $matches->count() === 1 ? $matches->first() : null;
        }
        $user = User::where('email', strtolower($login))->first();

        return $user && Hash::check($password, $user->password) ? $user : null;
    }

    /** Las cuentas pendientes de validación o suspendidas no inician sesión ni renuevan tokens. */
    public static function ensureCanSignIn(User $user): void
    {
        abort_if($user->status === 'PENDING', 403, 'Tu cuenta aún no ha sido validada por el superadministrador');
        abort_if($user->status === 'SUSPENDED', 403, 'Tu cuenta está suspendida. Contacta al superadministrador');
        abort_if($user->status === 'DELETED', 403, 'Esta cuenta fue eliminada');
        abort_if($user->role === 'WALK_IN', 403, 'Esta cuenta no puede iniciar sesión');
    }

    /** Datos del perfil para precargar formularios (p. ej. la facturación del checkout). */
    public function profile(Request $r)
    {
        return Api::ok('Perfil', self::profileView($r->user()));
    }

    /**
     * "Información de tu perfil": the customer edits their name, mobile and identity document.
     * The e-mail is the account's identity and does not change here.
     */
    public function updateProfile(Request $r)
    {
        $data = $r->validate([
            'firstName' => 'required|string|max:80', 'lastName' => 'nullable|string|max:80',
            'phone' => ['nullable', 'regex:/^9\d{8}$/'],
            'documentType' => 'nullable|required_with:documentNumber|in:DNI,CE,PASAPORTE',
            'documentNumber' => ['nullable', 'required_with:documentType', 'string', 'max:15', 'regex:/^[A-Za-z0-9]{6,15}$/'],
            // The SMS/WhatsApp consent from sign-up: withdrawing it must be as easy as giving it (DS 016-2024-JUS, art. 26.5).
            'contactConsent' => 'nullable|boolean',
        ], [], ['firstName' => 'nombre', 'lastName' => 'apellidos', 'phone' => 'celular', 'documentType' => 'tipo de documento', 'documentNumber' => 'número de documento']);
        if (($data['documentType'] ?? null) === 'DNI') {
            abort_unless(preg_match('/^\d{8}$/', $data['documentNumber']), 422, 'El DNI debe tener 8 dígitos');
        }
        $r->user()->update(['first_name' => trim($data['firstName']), 'last_name' => trim((string) ($data['lastName'] ?? '')) ?: null,
            'phone' => $data['phone'] ?? null, 'document_type' => $data['documentType'] ?? null,
            'document_number' => isset($data['documentNumber']) ? strtoupper(trim($data['documentNumber'])) : null]
            + (array_key_exists('contactConsent', $data) && $data['contactConsent'] !== null ? ['contact_consent' => (bool) $data['contactConsent']] : []));

        return Api::ok('Perfil actualizado', self::profileView($r->user()->fresh()));
    }

    /**
     * "Eliminar mi cuenta": queda como solicitud para el superadministrador, que la aprueba o la
     * rechaza en Usuarios. Mientras tanto la cuenta sigue funcionando y se puede cancelar.
     */
    public function requestDeletion(Request $r)
    {
        $data = $r->validate(['reason' => 'nullable|string|max:500'], [], ['reason' => 'motivo']);
        $user = $r->user();
        abort_if($user->role === 'SUPERADMIN', 403, 'Una cuenta de superadministrador no se elimina desde aquí');
        abort_if($user->deletion_requested_at !== null, 409, 'Ya enviaste una solicitud para eliminar tu cuenta');
        $reason = trim((string) ($data['reason'] ?? ''));
        $user->forceFill(['deletion_requested_at' => now(), 'deletion_reason' => $reason === '' ? null : $reason])->save();

        return Api::ok('Solicitud enviada', self::profileView($user->fresh()));
    }

    public function cancelDeletion(Request $r)
    {
        $user = $r->user();
        abort_if($user->deletion_requested_at === null, 409, 'No tienes una solicitud para eliminar tu cuenta');
        $user->forceFill(['deletion_requested_at' => null, 'deletion_reason' => null])->save();

        return Api::ok('Solicitud cancelada', self::profileView($user->fresh()));
    }

    private static function profileView(User $u): array
    {
        return ['email' => $u->email, 'firstName' => $u->first_name, 'lastName' => $u->last_name, 'documentType' => $u->document_type,
            'documentNumber' => $u->document_number, 'phone' => $u->phone, 'contactConsent' => (bool) $u->contact_consent,
            // Últimos datos de boleta ("03") y factura ("01") usados al comprar; el checkout los precarga.
            'billing' => $u->billing_defaults ?: null,
            // Quién retiró o recogió la última compra: nombre, celular y DNI.
            'pickupContact' => $u->pickup_contact ?: null,
            // Solicitud de eliminación pendiente de revisión del superadministrador.
            'deletionRequestedAt' => $u->deletion_requested_at ? Carbon::parse($u->deletion_requested_at)->toIso8601String() : null];
    }

    private function issue(User $user): array
    {
        $secret = config('commerce.jwt_secret');
        abort_if(strlen($secret) < 32, 503, 'JWT_SECRET no configurado');
        $refresh = Str::random(96);
        $user->forceFill(['last_login_at' => now()])->saveQuietly();
        DB::table('refresh_tokens')->insert(['id' => (string) Str::uuid(), 'user_id' => $user->id, 'token_hash' => hash('sha256', $refresh), 'expires_at' => now()->addDays(30), 'revoked' => false]);

        return ['accessToken' => JWT::encode(['iss' => 'syscon-auth', 'sub' => $user->id, 'email' => $user->email, 'given_name' => $user->first_name, 'family_name' => $user->last_name, 'iat' => time(), 'exp' => time() + 900, 'authorities' => array_merge(['ROLE_'.$user->role], $user->permissions()), 'pwd_change' => (bool) $user->must_change_password], $secret, 'HS256'), 'refreshToken' => $refresh, 'expiresInSeconds' => 900];
    }
}
