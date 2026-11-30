import logging


def configure_logging(log_level: str = "INFO") -> None:
    """Configure standardized application logging without exposing secrets."""
    level = getattr(logging, log_level.upper(), logging.INFO)
    logging.basicConfig(
        level=level,
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    )
