"""Published examples must agree with genuine data and the configured A2 provider."""

import json
import re

import pytest
from fastapi.testclient import TestClient

from app.core.config import BACKEND_DIR, Settings
from app.main import create_app


@pytest.fixture(scope="module")
def documented_client():
    pytest.importorskip("sklearn", reason="Install the model lock to verify genuine API examples")
    with TestClient(create_app(Settings(_env_file=None, model_provider="a2_aqi"))) as client:
        yield client


@pytest.mark.parametrize(
    "path,model,status",
    [
        ("/api/v1/predictions/aqi", "AQIPredictionRequest", 200),
        ("/api/v1/advisories", "AdvisoryRequest", 503),
    ],
)
def test_swagger_request_examples_are_usable(documented_client, path, model, status):
    spec = documented_client.get("/openapi.json").json()
    example = spec["components"]["schemas"][model]["examples"][0]
    response = documented_client.post(path, json=example)
    assert response.status_code == status, response.text
    assert "400" in spec["paths"][path]["post"]["responses"]
    if status == 503:
        assert response.json()["error"]["code"] == "advisory_unavailable"
        assert "Reserved" in spec["paths"][path]["post"]["responses"]["200"]["description"]
        assert "profile" not in response.json()


def test_swagger_aqi_example_matches_the_real_pipeline(documented_client):
    spec = documented_client.get("/openapi.json").json()
    expected = spec["components"]["schemas"]["AQIPredictionResponse"]["examples"][0]
    response = documented_client.post(
        "/api/v1/predictions/aqi", json={"location_id": "california", "date": "2021-01-01"}
    )
    actual = response.json()
    assert actual.pop("estimated_aqi") == pytest.approx(expected["estimated_aqi"], rel=0, abs=1e-9)
    assert actual == {key: value for key, value in expected.items() if key != "estimated_aqi"}
    assert "Phase" not in spec["info"]["description"]


def test_complete_get_documentation_examples_match_runtime(documented_client):
    text = (BACKEND_DIR / "docs/api-contract.md").read_text(encoding="utf-8")
    examples = [json.loads(block) for block in re.findall(r"~~~json\n(.*?)\n~~~", text, re.S)]
    complete = [body for body in examples if "dataset" not in body and "error" not in body]
    paths = [
        "/api/v1/locations",
        "/api/v1/air-quality/california/latest",
        "/api/v1/air-quality/california/history?start_date=2021-01-01&end_date=2021-01-01",
        "/api/v1/air-quality/california/history?start_date=2021-12-30&end_date=2022-01-01&granularity=monthly",
        "/health/ready",
    ]
    assert len(complete) == len(paths)
    for path, example in zip(paths, complete, strict=True):
        assert documented_client.get(path).json() == example
