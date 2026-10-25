"""A validated provider binding owns lifecycle state and a shared inference lock."""

import logging
from dataclasses import dataclass, field
from threading import Lock

from app.inference.contracts import ModelProvider, ProviderMetadata
from app.services.readiness import ComponentStatus

logger = logging.getLogger("phas.provider")


@dataclass(frozen=True)
class ProviderBinding:
    provider: ModelProvider
    metadata: ProviderMetadata
    status: ComponentStatus
    lock: Lock = field(default_factory=Lock, repr=False, compare=False)


def initialize_provider(provider: ModelProvider) -> ProviderBinding:
    try:
        provider.load()
        metadata = ProviderMetadata.model_validate(provider.metadata())
    except Exception as exc:
        # No traceback or arbitrary exception text: providers must also avoid profile logging.
        logger.error("Provider initialization failed: type=%s", type(exc).__name__)
        return ProviderBinding(provider, ProviderMetadata(), "unavailable")
    return ProviderBinding(provider, metadata, "ready" if metadata.ready else "not_configured")


def close_provider(binding: ProviderBinding) -> None:
    try:
        with binding.lock:
            binding.provider.close()
    except Exception as exc:
        logger.error("Provider shutdown failed: type=%s", type(exc).__name__)
