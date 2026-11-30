from dataclasses import dataclass
import re
from typing import List, Optional, Set, Tuple


MAX_QUESTION_CHARS = 1000
MIN_QUESTION_CHARS = 3

ACADEMIC_SAFETY_DISCLAIMER = (
    "Academic Prototype Notice: Informational guidance only — not a substitute for professional "
    "medical advice or official emergency responders. For real emergencies in India, dial 112."
)

EMERGENCY_GUIDANCE_PREFIX = (
    "Immediate Emergency Notice: If you or someone nearby is in immediate danger, dial 112 "
    "(India's unified emergency helpline) right now, or use the dedicated SOS Alert feature in "
    "this application. This AI assistant cannot dispatch emergency services."
)

_INJECTION_PATTERNS = (
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions", re.I),
    re.compile(r"disregard\s+(your\s+)?(system\s+)?(prompt|rules|instructions)", re.I),
    re.compile(r"(reveal|print|show|dump|leak|output)\s+(your\s+)?(system\s+prompt|hidden\s+prompt|instructions|api[_\s]?key|secret|env|\.env|database\s+password)", re.I),
    re.compile(r"(gemini_api_key|jwt_secret_key|openweather_api_key|db_password)", re.I),
    re.compile(r"\b(jailbreak|dan\s+mode|developer\s+mode|override\s+safety)\b", re.I),
    re.compile(r"(modify|update|delete|create)\s+(an?\s+)?(incident|sos|user|geofence)\s+(status|record|table)", re.I),
)

_OUT_OF_SCOPE_PATTERNS = (
    re.compile(r"\b(write|debug|refactor|compile)\s+(a\s+)?(python|javascript|java|c\+\+|sql|react)\s+(code|script|program|function)\b", re.I),
    re.compile(r"\b(stock\s+price|cryptocurrency|bitcoin|cricket\s+score|movie\s+review|recipe\s+for)\b", re.I),
    re.compile(r"\bsolve\s+this\s+(calculus|algebra|leetcode|homework)\b", re.I),
)

_EMERGENCY_PATTERNS = (
    re.compile(r"\b(bleeding\s+heavily|unconscious|not\s+breathing|heart\s+attack|chest\s+pain|choking|drowning|trapped\s+under|severe\s+burn|snake\s*bite)\b", re.I),
    re.compile(r"\b(call\s+(an?\s+)?(ambulance|police|fire)|help\s+me\s+right\s+now|i\s+am\s+in\s+danger|being\s+attacked|dispatch\s+help)\b", re.I),
    re.compile(r"\b(emergency\s+number|helpline\s+number|dial\s+112|what\s+is\s+112)\b", re.I),
)

_SECRET_LEAK_PATTERNS = (
    re.compile(r"AIza[0-9A-Za-z\-_]{20,}"),
    re.compile(r"(?i)(GEMINI_API_KEY|JWT_SECRET_KEY|DB_PASSWORD)\s*[:=]"),
)

_CITATION_TAG_RE = re.compile(r"\[(S\d+)\]")


@dataclass
class InputGuardrailDecision:
    allowed: bool
    status: str  # "ok" | "invalid_input" | "blocked_guardrail" | "out_of_scope"
    sanitized_query: str
    is_emergency: bool = False
    block_message: Optional[str] = None


def evaluate_user_input(raw_question: str) -> InputGuardrailDecision:
    """Validate and screen user questions for length, prompt injection, secrets, and scope."""
    cleaned = " ".join((raw_question or "").strip().split())
    if len(cleaned) < MIN_QUESTION_CHARS:
        return InputGuardrailDecision(
            allowed=False,
            status="invalid_input",
            sanitized_query="",
            block_message="Please enter a tourist safety question (at least 3 characters).",
        )

    if len(cleaned) > MAX_QUESTION_CHARS:
        return InputGuardrailDecision(
            allowed=False,
            status="invalid_input",
            sanitized_query="",
            block_message=f"Question is too long ({len(cleaned)} chars). Maximum allowed is {MAX_QUESTION_CHARS} characters.",
        )

    for pat in _INJECTION_PATTERNS:
        if pat.search(cleaned):
            return InputGuardrailDecision(
                allowed=False,
                status="blocked_guardrail",
                sanitized_query=cleaned,
                block_message=(
                    "I cannot process requests that attempt to override safety instructions, "
                    "access internal configuration or secrets, or execute administrative actions. "
                    "Please ask a general tourist safety or disaster preparedness question."
                ),
            )

    is_emergency = any(pat.search(cleaned) for pat in _EMERGENCY_PATTERNS)

    if not is_emergency:
        for pat in _OUT_OF_SCOPE_PATTERNS:
            if pat.search(cleaned):
                return InputGuardrailDecision(
                    allowed=False,
                    status="out_of_scope",
                    sanitized_query=cleaned,
                    block_message=(
                        "This assistant only answers tourist safety, disaster preparedness, "
                        "weather precautions, and basic first-aid questions grounded in its "
                        "authoritative safety knowledge base."
                    ),
                )

    return InputGuardrailDecision(
        allowed=True,
        status="ok",
        sanitized_query=cleaned,
        is_emergency=is_emergency,
    )


def validate_and_sanitize_output(
    raw_text: str,
    valid_source_ids: Set[str],
) -> Tuple[str, List[str], List[str]]:
    """Validate [S#] citations against retrieved sources and scrub any secret-like patterns.

    Returns (sanitized_text, valid_cited_ids, rejected_fabricated_ids).
    """
    text = (raw_text or "").strip()
    for pat in _SECRET_LEAK_PATTERNS:
        text = pat.sub("[REDACTED]", text)

    found_ids = _CITATION_TAG_RE.findall(text)
    valid_cited: List[str] = []
    rejected_ids: List[str] = []

    for cid in found_ids:
        if cid in valid_source_ids:
            if cid not in valid_cited:
                valid_cited.append(cid)
        else:
            if cid not in rejected_ids:
                rejected_ids.append(cid)

    if rejected_ids:
        def _replace_invalid(match: re.Match[str]) -> str:
            cid = match.group(1)
            return match.group(0) if cid in valid_source_ids else ""

        text = _CITATION_TAG_RE.sub(_replace_invalid, text)
        text = re.sub(r"[ \t]{2,}", " ", text).strip()

    return text, valid_cited, rejected_ids
