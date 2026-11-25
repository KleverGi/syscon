<?php

namespace App\Http\Controllers\Gateway;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Historial, Preguntas and Opiniones. Product questions and reviews are public to read;
 * the customer's own lists need a session; answering and moderating needs catalog:write.
 * The platform owns the rules (who bought what, limits); this only checks the shape.
 */
class EngagementGatewayController extends GatewayController
{
    public function productQuestions(string $id): JsonResponse
    {
        return $this->reply($this->api->request('GET', "/api/catalog/products/$id/questions"));
    }

    public function productReviews(string $id): JsonResponse
    {
        return $this->reply($this->api->request('GET', "/api/catalog/products/$id/reviews"));
    }

    public function history(Request $request): JsonResponse
    {
        if ($error = $this->requireLogin()) return $error;
        $method = $request->isMethod('DELETE') ? 'DELETE' : 'GET';
        return $this->reply($this->api->authenticated($method, '/api/me/history'));
    }

    public function historyItem(Request $request, string $id): JsonResponse
    {
        if ($error = $this->requireLogin()) return $error;
        $method = $request->isMethod('DELETE') ? 'DELETE' : 'POST';
        return $this->reply($this->api->authenticated($method, "/api/me/history/$id"));
    }

    public function myQuestions(): JsonResponse
    {
        if ($error = $this->requireLogin()) return $error;
        return $this->reply($this->api->authenticated('GET', '/api/me/questions'));
    }

    public function ask(Request $request, string $id): JsonResponse
    {
        if ($error = $this->requireLogin()) return $error;
        $data = $request->validate(['question' => 'required|string|min:5|max:500'], [], ['question' => 'pregunta']);
        return $this->reply($this->api->authenticated('POST', "/api/catalog/products/$id/questions", $data));
    }

    public function myReviews(): JsonResponse
    {
        if ($error = $this->requireLogin()) return $error;
        return $this->reply($this->api->authenticated('GET', '/api/me/reviews'));
    }

    public function review(Request $request, string $id): JsonResponse
    {
        if ($error = $this->requireLogin()) return $error;
        $data = $request->validate(['rating' => 'required|integer|between:1,5', 'comment' => 'nullable|string|max:1000'],
            [], ['rating' => 'calificación', 'comment' => 'comentario']);
        return $this->reply($this->api->authenticated('PUT', "/api/catalog/products/$id/review", $data));
    }

    public function adminQuestions(Request $request): JsonResponse
    {
        if ($error = $this->requirePermission('catalog:write')) return $error;
        $status = in_array($request->query('status'), ['PENDING', 'ANSWERED', 'HIDDEN'], true) ? '?status='.$request->query('status') : '';
        return $this->reply($this->api->authenticated('GET', '/api/admin/questions'.$status));
    }

    public function answer(Request $request, string $id): JsonResponse
    {
        if ($error = $this->requirePermission('catalog:write')) return $error;
        $data = $request->validate(['answer' => 'required|string|min:2|max:1000'], [], ['answer' => 'respuesta']);
        return $this->reply($this->api->authenticated('POST', "/api/admin/questions/$id/answer", $data));
    }

    public function hideQuestion(string $id): JsonResponse
    {
        if ($error = $this->requirePermission('catalog:write')) return $error;
        return $this->reply($this->api->authenticated('POST', "/api/admin/questions/$id/hide"));
    }

    public function adminReviews(): JsonResponse
    {
        if ($error = $this->requirePermission('catalog:write')) return $error;
        return $this->reply($this->api->authenticated('GET', '/api/admin/reviews'));
    }

    public function reviewVisibility(Request $request, string $id): JsonResponse
    {
        if ($error = $this->requirePermission('catalog:write')) return $error;
        $data = $request->validate(['hidden' => 'required|boolean']);
        return $this->reply($this->api->authenticated('POST', "/api/admin/reviews/$id/visibility", $data));
    }
}
