"""Runtime dependency status is separate from HTTP process liveness."""

from dataclasses import dataclass
from typing import Literal

ComponentStatus = Literal["not_configured", "unavailable", "ready"]


@dataclass(frozen=True)
class ReadinessState:
    data: ComponentStatus = "not_configured"
    models: ComponentStatus = "not_configured"

    @property
    def is_ready(self) -> bool:
        return self.data == "ready" and self.models == "ready"
