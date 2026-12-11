<?php

namespace App\Http\Controllers\Gateway;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

class PaymentGatewayController extends GatewayController
{
    /** Device ID de security.js de Mercado Pago para su antifraude (opcional). */
    private const DEVICE_ID = ['nullable', 'string', 'max:255', 'regex:/^[A-Za-z0-9._:-]+$/'];

    public function pay(Request $request): JsonResponse
    {
        if ($error = $this->requireLogin()) return $error;
        // Online gateways (SANDBOX is simulated): the platform rejects any that is not enabled.
        $data = $request->validate(['orderId' => 'required|uuid', 'provider' => 'required|in:MANUAL,SANDBOX,MERCADOPAGO,YAPE,CARD']);
        return $this->reply($this->api->authenticated('POST', '/api/payments', $data));
    }

    /** Yape through Mercado Pago: the browser already turned phone + approval code into a token. */
    public function yape(string $id, Request $request): JsonResponse
    {
        if ($error = $this->requireLogin()) return $error;
        $data = $request->validate(['token' => ['required', 'string', 'max:255', 'regex:/^[A-Za-z0-9_-]+$/'], 'deviceId' => self::DEVICE_ID]);
        return $this->reply($this->api->authenticated('POST', "/api/payments/$id/yape", $data));
    }

    /**
     * Mercado Pago no generó el token de Yape en el navegador: el intento no llega a la plataforma,
     * así que aquí queda registrado su motivo (sin celular ni código) para revisarlo.
     */
    public function yapeTokenError(Request $request): JsonResponse
    {
        if ($error = $this->requireLogin()) return $error;
        $data = $request->validate(['detail' => ['required', 'string', 'max:500'], 'deviceId' => ['nullable', 'boolean']]);
        Log::warning('Mercado Pago no generó el token de Yape', [
            'session' => substr(hash('sha256', session()->getId()), 0, 12),
            'detail' => preg_replace('/\d{6,}/', '***', $data['detail']),
            'deviceId' => (bool) ($data['deviceId'] ?? false),
        ]);
        return response()->json(['data' => null]);
    }

    /** Card filled in Mercado Pago's secure fields: only its token and data about it, never the number. */
    public function card(string $id, Request $request): JsonResponse
    {
        if ($error = $this->requireLogin()) return $error;
        $data = $request->validate([
            'token' => ['required', 'string', 'max:255', 'regex:/^[A-Za-z0-9_-]+$/'],
            'paymentMethodId' => ['required', 'string', 'max:40', 'regex:/^[a-z0-9_]+$/'],
            'issuerId' => ['nullable', 'string', 'max:20', 'regex:/^[A-Za-z0-9_-]+$/'],
            'installments' => ['required', 'integer', 'min:1', 'max:12'],
            'identificationType' => ['nullable', 'string', 'max:10', 'regex:/^[A-Za-z]+$/'],
            'identificationNumber' => ['nullable', 'string', 'max:20', 'regex:/^[A-Za-z0-9]+$/'],
            'savedCardId' => ['nullable', 'string', 'max:40', 'regex:/^[A-Za-z0-9_-]+$/'],
            'saveCard' => ['nullable', 'boolean'],
            'deviceId' => self::DEVICE_ID,
        ]);
        return $this->reply($this->api->authenticated('POST', "/api/payments/$id/card", $data));
    }

    /** Saved cards of the account in Mercado Pago's vault: brand, last 4 digits, expiry. */
    public function cards(): JsonResponse
    {
        if ($error = $this->requireLogin()) return $error;
        return $this->reply($this->api->authenticated('GET', '/api/me/cards'));
    }

    public function deleteCard(string $cardId): JsonResponse
    {
        if ($error = $this->requireLogin()) return $error;
        return $this->reply($this->api->authenticated('DELETE', '/api/me/cards/'.rawurlencode($cardId)));
    }

    /** Payment methods the checkout can offer (manual and enabled online gateways). */
    public function methods(): JsonResponse
    {
        return $this->reply($this->api->request('GET', '/api/payments/methods'));
    }

    public function payment(string $id): JsonResponse
    {
        if ($error = $this->requireLogin()) return $error;
        return $this->reply($this->api->authenticated('GET', "/api/payments/$id"));
    }

    /** Backoffice inbox: pending manual payments by default, oldest first. */
    public function adminPayments(Request $request): JsonResponse
    {
        if ($error = $this->requirePermission('payments:confirm')) return $error;
        $data = $request->validate([
            'status' => 'nullable|in:PENDING,IN_REVIEW,APPROVED,CANCELLED,REJECTED,REFUND_REQUIRED', 'q' => 'nullable|string|max:120',
            'page' => 'nullable|integer|min:1', 'perPage' => 'nullable|integer|min:1|max:100',
        ]);
        return $this->reply($this->api->authenticated('GET', '/api/admin/payments'.OrderGatewayController::query($data)));
    }

    /**
     * Transferencia, Yape o Plin: the customer sends the operation number and a screenshot or PDF
     * (up to 5 MB). The file travels to the platform as base64; the platform checks its content.
     */
    public function submitProof(string $id, Request $request): JsonResponse
    {
        if ($error = $this->requireLogin()) return $error;
        $data = $request->validate([
            'method' => 'required|in:TRANSFER,YAPE,PLIN',
            'operationNumber' => ['required', 'string', 'min:4', 'max:40', 'regex:/^[A-Za-z0-9-]+$/'],
            'proof' => 'required|file|mimes:jpg,jpeg,png,webp,pdf|max:5120',
        ], [], ['method' => 'medio de pago', 'operationNumber' => 'número de operación', 'proof' => 'captura del pago']);
        return $this->reply($this->api->authenticated('POST', "/api/payments/$id/proof", [
            'method' => $data['method'],
            'operationNumber' => $data['operationNumber'],
            'proof' => ['data' => base64_encode((string) file_get_contents($data['proof']->getRealPath()))],
        ]));
    }

    /** The screenshot: its buyer and the staff who check payments can open it. */
    public function proof(string $id): Response
    {
        if ($error = $this->requireLogin()) return $error;
        return $this->sendFile($this->api->download("/api/payments/$id/proof"));
    }

    public function rejectPayment(string $id, Request $request): JsonResponse
    {
        if ($error = $this->requirePermission('payments:confirm')) return $error;
        $data = $request->validate(['reason' => 'required|string|min:5|max:255'], [], ['reason' => 'motivo']);
        return $this->reply($this->api->authenticated('POST', "/api/payments/$id/reject", $data));
    }

    public function confirmPayment(string $id, Request $request): JsonResponse
    {
        if ($error = $this->requirePermission('payments:confirm')) return $error;
        $data = $request->validate(['reference' => 'required|string|max:255']);
        return $this->reply($this->api->authenticated('POST', "/api/payments/$id/confirm", $data));
    }
}
