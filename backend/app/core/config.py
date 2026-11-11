"""Validated settings; backend/.env is independent of the working directory."""

from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="PHAS_",
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="forbid",
    )

    model_provider: Literal["unavailable", "a2_aqi"] = "unavailable"

    data_path: Path = BACKEND_DIR / "assets/data/processed_daily_aqi_2021_2026.csv"

    @field_validator("data_path")
    @classmethod
    def resolve_data_path(cls, value: Path) -> Path:
        return value if value.is_absolute() else BACKEND_DIR / value

    app_name: str = Field(default="PHAS API", min_length=1, max_length=80)
    environment: Literal["development", "test", "production"] = "development"
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:5173", "http://127.0.0.1:5173"],
        max_length=16,
    )

    @field_validator("app_name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Application name must contain visible text.")
        return value.strip()

    @field_validator("cors_origins")
    @classmethod
    def validate_origins(cls, origins: list[str]) -> list[str]:
        for origin in origins:
            parsed = urlsplit(origin)
            if (
                parsed.scheme not in {"http", "https"}
                or not parsed.hostname
                or parsed.username is not None
                or parsed.password is not None
                or parsed.path
                or parsed.query
                or parsed.fragment
                or "*" in origin
                or any(char.isspace() for char in origin)
            ):
                raise ValueError("CORS entries must be explicit HTTP(S) origins without paths.")
            # Also reject invalid and out-of-range port numbers.
            _ = parsed.port
        return list(dict.fromkeys(origins))
