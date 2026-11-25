<?php

namespace App\Modules\Engagement;

use App\Support\Api;
use Illuminate\Http\Request;

/** Historial, Preguntas and Opiniones: the customer's side, the public product page and the staff. */
class EngagementController
{
    public function __construct(
        private HistoryService $history,
        private QuestionService $questions,
        private ReviewService $reviews,
    ) {}

    // Historial (signed-in customer)

    public function history(Request $r)
    {
        return Api::ok('Historial', $this->history->list($r->user()->id));
    }

    public function recordView(Request $r, string $id)
    {
        $this->history->record($r->user()->id, $id);

        return Api::ok('Visita registrada');
    }

    public function forget(Request $r, string $id)
    {
        $this->history->remove($r->user()->id, $id);

        return Api::ok('Producto quitado del historial');
    }

    public function clearHistory(Request $r)
    {
        $this->history->clear($r->user()->id);

        return Api::ok('Historial borrado');
    }

    // Public product page

    public function productQuestions(string $id)
    {
        return Api::ok('Preguntas del producto', $this->questions->forProduct($id));
    }

    public function productReviews(string $id)
    {
        return Api::ok('Opiniones del producto', $this->reviews->forProduct($id));
    }

    // Signed-in customer

    public function ask(Request $r, string $id)
    {
        return Api::ok('Pregunta enviada', $this->questions->ask($r->user()->id, $id, $r->all()), 201);
    }

    public function myQuestions(Request $r)
    {
        return Api::ok('Mis preguntas', $this->questions->mine($r->user()->id));
    }

    public function review(Request $r, string $id)
    {
        return Api::ok('Opinión guardada', $this->reviews->save($r->user()->id, $id, $r->all()));
    }

    public function myReviews(Request $r)
    {
        return Api::ok('Mis opiniones', $this->reviews->mine($r->user()->id));
    }

    // Staff (catalog:write)

    public function adminQuestions(Request $r)
    {
        $status = $r->query('status');

        return Api::ok('Preguntas', $this->questions->adminList(in_array($status, QuestionService::STATUSES, true) ? $status : null));
    }

    public function answer(Request $r, string $id)
    {
        return Api::ok('Respuesta publicada', $this->questions->answer($id, $r->all(), $r->user()?->id));
    }

    public function hideQuestion(string $id)
    {
        return Api::ok('Pregunta ocultada', $this->questions->hide($id));
    }

    public function adminReviews()
    {
        return Api::ok('Opiniones', $this->reviews->adminList());
    }

    public function reviewVisibility(Request $r, string $id)
    {
        return Api::ok('Opinión actualizada', $this->reviews->setHidden($id, $r->all()));
    }
}
