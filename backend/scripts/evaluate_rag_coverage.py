"""Evaluate supported, conversational and unsupported questions against the local index.

These questions are evaluation data only: they are never added to the corpus.
No Gemini calls or source downloads are made.
"""

import inspect
import json
from pathlib import Path
import sys
import time

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.services.rag_service import rag_service


FIRST_AID = "ircs-indian-first-aid-manual"
SDMA = "sdma-maharashtra-dos-donts"
CASES = [
    ("Snake bit me, what now?", [FIRST_AID], ["snake"]),
    ("snakebite first aid", [FIRST_AID], ["snake"]),
    ("How do I help someone who is choking?", [FIRST_AID], ["chok"]),
    ("A child is choking and cannot speak", [FIRST_AID], ["chok"]),
    ("CPR", [FIRST_AID], ["resuscitation", "compression", "cpr"]),
    ("My friend is not breathing", [FIRST_AID], ["breath", "resuscitation"]),
    ("What should I do if someone faints?", [FIRST_AID], ["faint"]),
    ("How do I stop a nosebleed?", [FIRST_AID], ["nose"]),
    ("Someone is bleeding badly from a cut", [FIRST_AID], ["bleed"]),
    ("How should I cool a burn?", [FIRST_AID], ["burn"]),
    ("A dog bit me", [FIRST_AID], ["bite", "bites", "rabies"]),
    ("What do I do for a broken arm?", [FIRST_AID], ["fracture", "broken"]),
    ("What is the recovery position?", [FIRST_AID], ["recovery"]),
    ("What are the signs of hypothermia?", [FIRST_AID, "ndma-cold-wave-frost-guidelines"], ["hypothermia"]),
    ("How can I prevent frostbite?", [FIRST_AID, "ndma-cold-wave-frost-guidelines"], ["frostbite"]),
    ("Someone has heat stroke", [FIRST_AID, "ndma-cooling-centre-heatwave", SDMA], ["heat", "stroke"]),
    ("How to stay safe in a heatwave?", ["ndma-cooling-centre-heatwave", SDMA], ["heat"]),
    ("Can I drink alcohol to stay warm in cold weather?", ["ndma-cold-wave-frost-guidelines", FIRST_AID, SDMA], ["alcohol"]),
    ("Can I drive through a flooded road?", [SDMA, "ndma-flood-guidelines"], ["flood", "drive"]),
    ("Water is rising quickly near our campsite", [SDMA, "ndma-flood-guidelines"], ["flood"]),
    ("What should I do during an earth quake?", [SDMA, "ndma-earthquake-guidelines"], ["earthquake"]),
    ("There is a land slide near our hill road", [SDMA, "ndma-landslide-avalanche-guidelines"], ["landslide"]),
    ("lightening safety outdoors", [SDMA, "ndma-thunderstorm-lightning-guidelines"], ["lightning"]),
    ("Can I shelter under a tree during a thunderstorm?", [SDMA, "ndma-thunderstorm-lightning-guidelines"], ["tree"]),
    ("What precautions should I take on a tourist boat?", ["ndma-boat-safety-guidelines"], ["boat"]),
    ("What is a GLOF?", ["ndma-glof-himalayan-hazards"], ["glacial", "glof"]),
    ("What are the warning signs of a landslide?", [SDMA, "ndma-landslide-avalanche-guidelines"], ["landslide"]),
    ("What should I do if an avalanche happens?", ["ndma-landslide-avalanche-guidelines"], ["avalanche"]),
    ("flood precautions", [SDMA, "ndma-flood-guidelines"], ["flood"]),
    ("first aid for drowning", [FIRST_AID], ["drown"]),
    ("How should I prepare for a cyclone?", [SDMA], ["cyclone"]),
    ("What to do during lightning and flooding?", [SDMA, "ndma-thunderstorm-lightning-guidelines", "ndma-flood-guidelines"], ["lightning", "flood"]),
    ("Which hotel has the best Wi-Fi password in Manali?", [], []),
    ("Which hospital has an ICU bed available right now?", [], []),
    ("What is the weather in Manali right now?", [], []),
    ("What is the current price of Bitcoin?", [], []),
]
FOLLOWUPS = [
    ("What should I avoid?", "How can I stay safe during a flood?", [SDMA, "ndma-flood-guidelines"], ["flood"]),
    ("And for children?", "What first aid should I give someone who is choking?", [FIRST_AID], ["chok", "child"]),
    ("What are its symptoms?", "Explain hypothermia during mountain travel.", [FIRST_AID, "ndma-cold-wave-frost-guidelines"], ["hypothermia"]),
]


def main():
    records = []
    supported = "conversation_history" in inspect.signature(rag_service.retrieve).parameters
    for question, expected, words, history in [(*c, []) for c in CASES] + [(q, d, w, [{"role": "user", "content": h}]) for q, h, d, w in FOLLOWUPS]:
        start = time.perf_counter()
        result = rag_service.retrieve(question, **({"conversation_history": history} if supported else {}))
        docs = [s.doc_id for s in result.sources]
        text = " ".join(s.excerpt.lower() for s in result.sources)
        passed = bool(set(docs) & set(expected)) and any(w in text for w in words) if expected else result.insufficient_context
        records.append(dict(question=question, followup=bool(history), expected_docs=expected, actual_docs=docs, passed=bool(passed), insufficient=result.insufficient_context, milliseconds=round((time.perf_counter()-start)*1000, 2)))
        if not passed:
            print("FAIL", question, "->", docs, "score", result.sources[0].similarity_score if result.sources else None, flush=True)
    totals = dict(total=len(records), passed=sum(r["passed"] for r in records), supported_passed=sum(r["passed"] for r in records if r["expected_docs"]), supported_total=sum(bool(r["expected_docs"]) for r in records), unsupported_passed=sum(r["passed"] for r in records if not r["expected_docs"]), unsupported_total=sum(not r["expected_docs"] for r in records))
    target=BACKEND_DIR.parent/'tmp/rag_coverage_latest.json'
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(dict(summary=totals, cases=records),indent=2),encoding='utf-8')
    print(json.dumps(totals), flush=True)


if __name__ == "__main__":
    main()
