import logging


def configure_logging(log_level: str = "INFO") -> None:
    """Configure standardized application logging without exposing secrets."""
    level = getattr(logging, log_level.upper(), logging.INFO)
    logging.basicConfig(
        level=level,
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    )
    # Prevent httpx/httpcore from logging full external request URLs containing API query parameters.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)
