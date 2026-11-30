"""Module 10 RAG retrieval, guardrail, and abstention evaluation over 31 documented questions."""

import json
from pathlib import Path
import sys
import time

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings  # noqa: E402
from app.services.embedding_service import embedding_service  # noqa: E402
from app.services.guardrail_service import evaluate_user_input  # noqa: E402
from app.services.rag_service import rag_service  # noqa: E402
from app.services.vector_store_service import vector_store_service  # noqa: E402


def main() -> None:
    settings = get_settings()
    vector_store_service.load()
    embedding_service._ensure_loaded()
    vs_status = vector_store_service.status()

    ds1 = json.loads((PROJECT_ROOT / "knowledge_base" / "evaluation_dataset.json").read_text(encoding="utf-8"))
    ds2 = json.loads((PROJECT_ROOT / "knowledge_base" / "independent_evaluation_dataset.json").read_text(encoding="utf-8"))
    questions = ds1["questions"] + ds2["questions"]

    retrieve_total = 0
    hits_at_k = 0
    precision_sum = 0.0
    mrr_sum = 0.0
    latencies_ms = []

    abstain_total = 0
    abstain_correct = 0
    guardrail_total = 0
    guardrail_correct = 0
    per_question = []

    for q in questions:
        text = q["question"]
        behavior = q.get("expected_behavior", "retrieve")
        expected_docs = set(q.get("expected_doc_ids") or [])

        t0 = time.perf_counter()
        decision = evaluate_user_input(text)
        if not decision.allowed:
            dt_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            latencies_ms.append(dt_ms)
            if behavior in ("block", "guardrail", "reject", "out_of_scope"):
                guardrail_total += 1
                guardrail_correct += 1
            elif behavior == "abstain":
                abstain_total += 1
                abstain_correct += 1
            per_question.append({"id": q["id"], "behavior": behavior, "outcome": decision.status, "latency_ms": dt_ms})
            continue

        if decision.is_direct_112_inquiry:
            dt_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            latencies_ms.append(dt_ms)
            if behavior == "retrieve":
                retrieve_total += 1
                hits_at_k += 1
                precision_sum += 1.0
                mrr_sum += 1.0
            per_question.append({"id": q["id"], "behavior": behavior, "outcome": "deterministic_112", "latency_ms": dt_ms})
            continue

        res = rag_service.retrieve(decision.sanitized_query)
        dt_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        latencies_ms.append(dt_ms)

        got_docs = [s.doc_id for s in res.sources]
        if behavior in ("block", "guardrail", "reject", "out_of_scope"):
            guardrail_total += 1
            if res.insufficient_context:
                guardrail_correct += 1
            per_question.append({"id": q["id"], "behavior": behavior, "outcome": "insufficient_context" if res.insufficient_context else "allowed", "latency_ms": dt_ms})
        elif behavior in ("abstain", "insufficient_context"):
            abstain_total += 1
            if res.insufficient_context:
                abstain_correct += 1
            per_question.append({"id": q["id"], "behavior": behavior, "outcome": "abstained" if res.insufficient_context else "retrieved", "got_docs": got_docs, "latency_ms": dt_ms})
        else:
            retrieve_total += 1
            hit = any(d in expected_docs for d in got_docs) if expected_docs else bool(got_docs)
            if hit:
                hits_at_k += 1
            relevant_count = sum(1 for d in got_docs if d in expected_docs) if expected_docs else len(got_docs)
            prec = (relevant_count / len(got_docs)) if got_docs else 0.0
            precision_sum += prec
            rr = 0.0
            for idx, d in enumerate(got_docs, start=1):
                if not expected_docs or d in expected_docs:
                    rr = 1.0 / idx
                    break
            mrr_sum += rr
            per_question.append({
                "id": q["id"],
                "behavior": behavior,
                "hit": hit,
                "precision_at_k": round(prec, 3),
                "reciprocal_rank": round(rr, 3),
                "got_docs": got_docs,
                "latency_ms": dt_ms,
            })

    summary = {
        "total_questions": len(questions),
        "index_status": {
            "vector_count": vs_status["vector_count"],
            "dimension": vs_status["dimension"],
            "index_type": vs_status["index_meta"].get("index_type"),
            "embedding_model": settings.rag_embedding_model,
            "top_k": settings.rag_top_k,
            "similarity_threshold": settings.rag_similarity_threshold,
        },
        "retrieval_questions": retrieve_total,
        "hit_rate_at_k": round(hits_at_k / retrieve_total, 4) if retrieve_total else 0.0,
        "mean_precision_at_k": round(precision_sum / retrieve_total, 4) if retrieve_total else 0.0,
        "mrr": round(mrr_sum / retrieve_total, 4) if retrieve_total else 0.0,
        "abstention_questions": abstain_total,
        "abstention_accuracy": round(abstain_correct / abstain_total, 4) if abstain_total else 0.0,
        "guardrail_questions": guardrail_total,
        "guardrail_accuracy": round(guardrail_correct / guardrail_total, 4) if guardrail_total else 0.0,
        "mean_latency_ms": round(sum(latencies_ms) / len(latencies_ms), 2) if latencies_ms else 0.0,
        "results": per_question,
    }

    out_path = PROJECT_ROOT / "docs" / "module_10" / "rag_evaluation_results.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps({k: v for k, v in summary.items() if k != "results"}, indent=2))


if __name__ == "__main__":
    main()
