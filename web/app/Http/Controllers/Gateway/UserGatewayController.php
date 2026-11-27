<?php

namespace App\Http\Controllers\Gateway;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Staff accounts (/api/admin/users, users:manage) and the staff audit log (/api/admin/audit, audit:view): superadmin only. */
class UserGatewayController extends GatewayController
{
    public function users(Request $request): JsonResponse
    {
        if ($error = $this->requirePermission('users:manage')) return $error;
        if ($request->isMethod('GET')) {
            $data = $request->validate([
                'role' => 'nullable|in:SUPERADMIN,ADMIN,SELLER,CUSTOMER,STAFF',
                'status' => 'nullable|in:ACTIVE,PENDING,SUSPENDED,DELETED',
                'deletion' => 'nullable|in:requested',
                'q' => 'nullable|string|max:100',
                'page' => 'nullable|integer|min:1',
            ]);
            return $this->reply($this->api->authenticated('GET', '/api/admin/users'.OrderGatewayController::query($data)));
        }
        $data = $request->validate([
            'email' => 'required|email|max:255',
            'firstName' => 'required|string|max:80',
            'lastName' => 'required|string|max:80',
            'documentType' => 'required|in:DNI,CE,PASAPORTE',
            'documentNumber' => 'required|string|max:15',
            'phone' => ['required', 'regex:/^9\d{8}$/'],
            'role' => 'sometimes|in:CUSTOMER,ADMIN,SELLER',
            'permissions' => 'nullable|array|max:20',
            'permissions.*' => 'string|max:40',
        ]);
        return $this->reply($this->api->authenticated('POST', '/api/admin/users', $data));
    }

    /** validate, suspend, reactivate, reset-password or approve/reject a deletion request; the platform decides which ones apply. */
    public function action(string $id, string $action): JsonResponse
    {
        if ($error = $this->requirePermission('users:manage')) return $error;
        return $this->reply($this->api->authenticated('POST', "/api/admin/users/$id/$action"));
    }

    /** Customer or admin (with the chosen modules); the only superadmin is not changed here. */
    public function role(Request $request, string $id): JsonResponse
    {
        if ($error = $this->requirePermission('users:manage')) return $error;
        $data = $request->validate([
            'role' => 'required|in:CUSTOMER,ADMIN,SELLER',
            'permissions' => 'nullable|array|max:20',
            'permissions.*' => 'string|max:40',
        ]);
        return $this->reply($this->api->authenticated('POST', "/api/admin/users/$id/role", $data));
    }

    /** Personal data of one admin (superadmin only). */
    public function update(Request $request, string $id): JsonResponse
    {
        if ($error = $this->requirePermission('users:manage')) return $error;
        $data = $request->validate([
            'email' => 'nullable|email|max:255',
            'firstName' => 'required|string|max:80',
            'lastName' => 'required|string|max:80',
            'documentType' => 'required|in:DNI,CE,PASAPORTE',
            'documentNumber' => 'required|string|max:15',
            'phone' => ['required', 'regex:/^9\d{8}$/'],
        ]);
        return $this->reply($this->api->authenticated('PUT', "/api/admin/users/$id", $data));
    }

    /** Permissions of one admin, or back to the standard set with default=true. */
    public function permissions(Request $request, string $id): JsonResponse
    {
        if ($error = $this->requirePermission('users:manage')) return $error;
        $data = $request->validate([
            'default' => 'sometimes|boolean',
            'permissions' => 'required_unless:default,true|array|max:20',
            'permissions.*' => 'string|max:40',
        ]);
        return $this->reply($this->api->authenticated('PUT', "/api/admin/users/$id/permissions", $data));
    }

    public function audit(Request $request): JsonResponse
    {
        if ($error = $this->requirePermission('audit:view')) return $error;
        $data = $request->validate([
            'userId' => 'nullable|uuid',
            'role' => 'nullable|in:SUPERADMIN,ADMIN,SELLER',
            'from' => 'nullable|date_format:Y-m-d',
            'to' => 'nullable|date_format:Y-m-d',
            'page' => 'nullable|integer|min:1',
        ]);
        return $this->reply($this->api->authenticated('GET', '/api/admin/audit'.OrderGatewayController::query($data)));
    }
}
