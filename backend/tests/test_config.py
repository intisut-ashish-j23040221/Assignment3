"""Settings validation and .env precedence use temporary files only."""

from pathlib import Path

import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_defaults() -> None:
    settings = Settings(_env_file=None)
    assert settings.environment == "development"
    assert settings.cors_origins == ["http://localhost:5173", "http://127.0.0.1:5173"]


def test_environment_overrides_dotenv(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    env = tmp_path / ".env"
    env.write_text(
        'PHAS_APP_NAME="File Name"\nPHAS_CORS_ORIGINS=\'["https://example.test"]\'\n',
        encoding="utf-8",
    )
    monkeypatch.setenv("PHAS_APP_NAME", "Environment Name")
    settings = Settings(_env_file=env)
    assert settings.app_name == "Environment Name"
    assert settings.cors_origins == ["https://example.test"]


def test_json_array_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("PHAS_CORS_ORIGINS", '["https://example.test:8443"]')
    assert Settings(_env_file=None).cors_origins == ["https://example.test:8443"]


@pytest.mark.parametrize(
    "origin",
    [
        "*",
        "ftp://example.test",
        "http://example.test/",
        "https://example.test/path",
        "https://user:password@example.test",
        "http://example.test?query=1",
        "http://example.test#fragment",
        "http://*.example.test",
        "http://exam ple.test",
        "http://example.test:99999",
        "not-an-origin",
    ],
)
def test_invalid_origins_fail_startup(origin: str) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, cors_origins=[origin])


def test_names_and_duplicate_origins() -> None:
    settings = Settings(
        _env_file=None, app_name=" PHAS ", cors_origins=["http://localhost:5173"] * 2
    )
    assert settings.app_name == "PHAS"
    assert settings.cors_origins == ["http://localhost:5173"]
    with pytest.raises(ValidationError):
        Settings(_env_file=None, app_name="   ")


def test_unknown_dotenv_key_rejected(tmp_path: Path) -> None:
    env = tmp_path / ".env"
    env.write_text("PHAS_ENVIRONMNET=development\n", encoding="utf-8")
    with pytest.raises(ValidationError):
        Settings(_env_file=env)


def test_invalid_environment_rejected() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, environment="typo")


def test_relative_data_path_is_backend_relative() -> None:
    from app.core.config import BACKEND_DIR

    assert Settings(_env_file=None, data_path="assets/data/custom.csv").data_path == (
        BACKEND_DIR / "assets/data/custom.csv"
    )


def test_dotenv_example_matches_default_verified_data_path() -> None:
    from app.core.config import BACKEND_DIR

    default_settings = Settings(_env_file=None)
    example_settings = Settings(_env_file=BACKEND_DIR / ".env.example")
    assert example_settings.data_path == default_settings.data_path
