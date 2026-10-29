"""Deterministic application fixtures; never load a developer's .env."""

import os
from collections.abc import Iterator

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


@pytest.fixture(autouse=True)
def isolate_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in list(os.environ):
        if key.startswith("PHAS_"):
            monkeypatch.delenv(key)


@pytest.fixture
def app() -> FastAPI:
    return create_app(Settings(_env_file=None, environment="test"))


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    # The context manager runs actual startup/shutdown, unlike an unentered client.
    with TestClient(app) as test_client:
        yield test_client
