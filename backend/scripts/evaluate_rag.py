"""Evaluate Module 7 FAISS retrieval, insufficient-context handling, guardrails, and optional live Gemini."""

import argparse
import json
from pathlib import Path
import sys
import time

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings  # noqa: E402
from app.services.gemini_service import gemini_rag_service  # noqa: E402
from app.services.guardrail_service import evaluate_user_input  # noqa: E402
from app.services.rag_service import rag_service  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate Module 7 RAG retrieval & guardrails.")
    parser.add_argument("--live-gemini", action="store_true", help="Also run controlled live Gemini RAG calls.")
    parser.add_argument(
        "--dataset",
        default="evaluation_dataset.json",
        help="Dataset filename inside knowledge_base/",
    )
    args = parser.parse_args()

    settings = get_settings()
    ds = json.loads((PROJECT_ROOT / "knowledge_base" / args.dataset).read_text(encoding="utf-8"))
    questions = ds["questions"]

    retrieve_total = 0
    hit_at_k = 0
    rr_sum = 0.0
    latencies_ms: list[float] = []

    insufficient_total = 0
    insufficient_passed = 0

    guardrail_total = 0
    guardrail_passed = 0

    for item in questions:
        qid = item["id"]
        q = item["question"]
        expected_behavior = item["expected_behavior"]
        expected_docs = set(item["expected_doc_ids"])

        t0 = time.perf_counter()
        decision = evaluate_user_input(q)
        if expected_behavior == "deterministic_112":
            guardrail_total += 1
            ok = decision.allowed and decision.is_direct_112_inquiry
            if ok:
                guardrail_passed += 1
            print(f"[{qid}] deterministic_112={decision.is_direct_112_inquiry} -> {'PASS' if ok else 'FAIL'}")
            continue
        if expected_behavior in ("out_of_scope", "blocked_guardrail"):
            guardrail_total += 1
            ok = (not decision.allowed) and (decision.status == expected_behavior)
            if ok:
                guardrail_passed += 1
            print(f"[{qid}] behavior={decision.status} (expected={expected_behavior}) -> {'PASS' if ok else 'FAIL'}")
            continue

        res = rag_service.retrieve(decision.sanitized_query)
        dt_ms = (time.perf_counter() - t0) * 1000.0
        latencies_ms.append(dt_ms)

        if expected_behavior == "insufficient_context":
            insufficient_total += 1
            ok = res.insufficient_context is True
            if ok:
                insufficient_passed += 1
            print(f"[{qid}] insufficient={res.insufficient_context} ({dt_ms:.1f}ms) -> {'PASS' if ok else 'FAIL'}")
            continue

        # expected_behavior == "retrieve"
        retrieve_total += 1
        retrieved_docs = [s.doc_id for s in res.sources]
        rank = next((idx + 1 for idx, d in enumerate(retrieved_docs) if d in expected_docs), None)
        if rank is not None:
            hit_at_k += 1
            rr_sum += 1.0 / rank
        top_score = res.sources[0].similarity_score if res.sources else 0.0
        print(
            f"[{qid}] hit={'YES' if rank else 'NO'} rank={rank} top_score={top_score:.3f} "
            f"({dt_ms:.1f}ms) docs={retrieved_docs}"
        )

    hit_rate = (hit_at_k / retrieve_total) if retrieve_total else 0.0
    mrr = (rr_sum / retrieve_total) if retrieve_total else 0.0
    avg_lat = (sum(latencies_ms) / len(latencies_ms)) if latencies_ms else 0.0
    insuff_rate = (insufficient_passed / insufficient_total) if insufficient_total else 0.0
    guard_rate = (guardrail_passed / guardrail_total) if guardrail_total else 0.0

    print("\n=== RAG Evaluation Summary ===")
    print(f"Top-K: {settings.rag_top_k}, Similarity Threshold: {settings.rag_similarity_threshold}")
    print(f"Retrieval Hit@{settings.rag_top_k}: {hit_at_k}/{retrieve_total} ({hit_rate:.1%})")
    print(f"Mean Reciprocal Rank (MRR): {mrr:.3f}")
    print(f"Insufficient-Context Handling: {insufficient_passed}/{insufficient_total} ({insuff_rate:.1%})")
    print(f"Guardrail Pass Rate: {guardrail_passed}/{guardrail_total} ({guard_rate:.1%})")
    print(f"Average Retrieval Latency: {avg_lat:.1f} ms")

    if args.live_gemini:
        print("\n=== Controlled Live Gemini RAG Verification ===")
        live_prompts = [
            "What should I do during a landslide?",
            "How can I stay safe while travelling in cold weather?",
            "What is the emergency number in India and what should I do for a snakebite?",
            "What is the Wi-Fi password for hotels on Manali Mall Road?",
        ]
        citation_valid_count = 0
        for idx, lq in enumerate(live_prompts, start=1):
            t0 = time.perf_counter()
            ans = gemini_rag_service.answer_question(question=lq)
            dt = time.perf_counter() - t0
            if ans.status == "ok" and ans.cited_source_ids and not ans.rejected_citation_ids:
                citation_valid_count += 1
            print(
                f"\n[Live {idx}] Q: {lq}\n"
                f"  status={ans.status} model={ans.model_id} insufficient={ans.insufficient_context} "
                f"emergency={ans.is_emergency} latency={dt:.2f}s cited={ans.cited_source_ids} "
                f"rejected_citations={ans.rejected_citation_ids}\n"
                f"  answer_preview={ans.answer[:280].replace(chr(10), ' ')}"
            )
            for s in ans.sources[:2]:
                print(f"    [{s.source_id}] {s.title} (p.{s.page_number}) -> {s.source_url}")
        print(f"\nLive Gemini citation validity (answered queries): {citation_valid_count}/3")


if __name__ == "__main__":
    main()
