"""Guidance rules use synthetic profiles/boundary values; HTTP predictions use genuine A2 assets."""

import itertools
import json
import math
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings
from app.inference.a2_aqi import A2AQIProvider
from app.main import create_app
from app.schemas.prediction import AdvisoryResponse, HealthProfile
from app.services.advisory import build_guidance, categorize_aqi
from tests.provider_fakes import profile_payload

BASE = {"location_id": "california", "date": "2021-01-01"}
ADVISORIES = "/api/v1/advisories"
REFERENCE = json.loads((Path(__file__).parent / "fixtures/latest_aqi_reference.json").read_text())[
    "cases"
]


@pytest.mark.parametrize(
    "value,integer,category",
    [
        (0, 0, "Good"),
        (0.01, 1, "Good"),
        (49.999, 50, "Good"),
        (50, 50, "Good"),
        (math.nextafter(50.0, math.inf), 51, "Moderate"),
        (51, 51, "Moderate"),
        (99.999, 100, "Moderate"),
        (100, 100, "Moderate"),
        (math.nextafter(100.0, math.inf), 101, "Unhealthy for Sensitive Groups"),
        (101, 101, "Unhealthy for Sensitive Groups"),
        (149.999, 150, "Unhealthy for Sensitive Groups"),
        (150, 150, "Unhealthy for Sensitive Groups"),
        (math.nextafter(150.0, math.inf), 151, "Unhealthy"),
        (151, 151, "Unhealthy"),
        (199.999, 200, "Unhealthy"),
        (200, 200, "Unhealthy"),
        (math.nextafter(200.0, math.inf), 201, "Very Unhealthy"),
        (201, 201, "Very Unhealthy"),
        (299.999, 300, "Very Unhealthy"),
        (300, 300, "Very Unhealthy"),
        (math.nextafter(300.0, math.inf), 301, "Hazardous"),
        (301, 301, "Hazardous"),
        (499.999, 500, "Hazardous"),
        (500, 500, "Hazardous"),
    ],
)
def test_all_category_boundaries_and_continuous_policy(value, integer, category):
    assert categorize_aqi(value) == (integer, category)


@pytest.mark.parametrize(
    "value", [-0.01, 500.01, float("nan"), float("inf"), -float("inf"), True, "50", None]
)
def test_category_rejects_invalid_values_without_clipping(value):
    with pytest.raises(ValidationError):
        categorize_aqi(value)


@pytest.mark.parametrize("aqi", [25.0, 75.0, 125.0, 175.0, 250.0, 350.0])
def test_all_profile_combinations_have_deterministic_limited_rules(aqi):
    # 256 boolean combinations x four age boundaries, for each of the six categories.
    fields = [key for key in profile_payload() if key != "age_years"]
    for flags in itertools.product([False, True], repeat=len(fields)):
        for age in [18, 64, 65, 85]:
            values = dict(zip(fields, flags, strict=True))
            profile = HealthProfile(age_years=age, **values)
            before = profile.model_dump()
            result = build_guidance(aqi, profile)
            expected_sensitive = (
                values["has_asthma"]
                or values["has_copd"]
                or values["has_heart_disease"]
                or age >= 65
            )
            assert result.sensitivity_guidance == (
                "sensitive_groups" if expected_sensitive else "general_population"
            )
            assert result == build_guidance(aqi, profile)
            assert profile.model_dump() == before
            assert len(result.recommendations) == len(set(result.recommendations))
            assert (
                not {"profile", "health_vulnerability", "exposure_group"}
                & result.model_dump().keys()
            )
            # Non-selected fields do not manufacture extra sensitivity or change recommendations.
            limited = HealthProfile(
                **{
                    **before,
                    "is_female": False,
                    "is_obese": False,
                    "has_hypertension": False,
                    "has_diabetes": False,
                    "is_current_smoker": False,
                }
            )
            assert result == build_guidance(aqi, limited)


@pytest.mark.parametrize("field", ["has_asthma", "has_copd", "has_heart_disease", "older_adult"])
def test_each_supported_factor_changes_applicable_precautions(field):
    values = profile_payload(has_asthma=False)
    general = build_guidance(175.25, HealthProfile(**values))
    values["age_years" if field == "older_adult" else field] = (
        65 if field == "older_adult" else True
    )
    sensitive = build_guidance(175.25, HealthProfile(**values))
    assert general.recommendations[0].startswith("Reduce")
    assert sensitive.recommendations[0].startswith("Avoid")
    assert general.aqi_category == sensitive.aqi_category == "Unhealthy"
    assert sensitive.sensitivity_guidance == "sensitive_groups"
    assert any("breathing care plan" in text for text in sensitive.recommendations) == (
        field in {"has_asthma", "has_copd"}
    )
    assert any("palpitations" in text for text in sensitive.recommendations) == (
        field == "has_heart_disease"
    )


@pytest.mark.parametrize("sensitive", [False, True])
@pytest.mark.parametrize(
    "aqi,verb", [(25, "This"), (75, "If"), (125, None), (175, None), (250, "Avoid"), (350, "Avoid")]
)
def test_activity_guidance_follows_category_and_audience(aqi, verb, sensitive):
    result = build_guidance(aqi, HealthProfile(**profile_payload(has_asthma=sensitive)))
    text = result.recommendations[0]
    if verb is None:
        verb = (
            ("Choose" if sensitive else "Consider")
            if aqi == 125
            else ("Avoid" if sensitive else "Reduce")
        )
    assert text.startswith(verb)
    if aqi == 75:
        assert "unusually sensitive" in text  # Asthma is not equated with unusual sensitivity.
    if aqi == 350:
        assert "outdoor physical activity" in text
    assert any("dangerous heat" in item for item in result.recommendations) == (aqi >= 175)


def test_multiple_conditions_do_not_escalate_category_or_duplicate_guidance():
    single = build_guidance(125, HealthProfile(**profile_payload()))
    multiple = build_guidance(
        125, HealthProfile(**profile_payload(age_years=85, has_copd=True, has_heart_disease=True))
    )
    assert single.aqi_category == multiple.aqi_category == "Unhealthy for Sensitive Groups"
    assert single.recommendations[0] == multiple.recommendations[0]
    assert sum("breathing care plan" in item for item in multiple.recommendations) == 1
    assert sum("palpitations" in item for item in multiple.recommendations) == 1


def test_sources_are_static_and_results_do_not_share_mutable_lists():
    profile = HealthProfile(**profile_payload())
    first = build_guidance(175, profile)
    second = build_guidance(175, profile)
    assert {source.id for source in first.guidance_sources} == {
        "aqi-basics",
        "aqi-brochure",
        "particle-guide",
        "ozone-guide",
        "older-adults",
    }
    first.recommendations.clear()
    first.guidance_sources[0].title = "TEST MUTATION"
    assert build_guidance(175, profile) == second


@pytest.fixture(scope="module")
def real_client():
    pytest.importorskip("sklearn")
    app = create_app(Settings(_env_file=None, model_provider="a2_aqi"))
    with TestClient(app) as client:
        yield app, client


@pytest.mark.parametrize("case", REFERENCE, ids=lambda c: c["state"] + c["date"])
def test_real_advisory_matches_verified_aqi_without_changing_inference(real_client, case):
    _, client = real_client
    selection = {"location_id": case["state"].lower().replace(" ", "-"), "date": case["date"]}
    response = client.post(
        ADVISORIES,
        json={**selection, "profile": profile_payload()},
        headers={"Origin": "http://localhost:5173"},
    )
    assert response.status_code == 200
    result = response.json()
    assert result["estimated_aqi"] == pytest.approx(case["prediction"], abs=1e-9, rel=0)
    prediction = client.post("/api/v1/predictions/aqi", json=selection).json()
    assert result["estimated_aqi"] == prediction["estimated_aqi"]
    assert prediction["reference_aqi"] == case["reference_aqi"]
    assert result["category_aqi"] == math.ceil(case["prediction"])
    assert result["model_version"] == prediction["model_version"]
    assert result["data_version"] == prediction["data_version"]
    assert result["is_live"] is False and result["guidance_kind"] == "rule_based_airnow"
    assert (
        not {"profile", "health_vulnerability", "exposure_group", "reference_aqi"} & result.keys()
    )
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_concurrent_advisories_are_deterministic_and_private(real_client, caplog):
    app, client = real_client
    before = dict(vars(app.state.model_provider))
    payload = {**BASE, "profile": profile_payload(age_years=85, has_heart_disease=True)}

    def request(_):
        result = client.post(ADVISORIES, json=payload)
        assert result.status_code == 200
        return result.headers["x-request-id"], result.json()

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(request, range(40)))
    assert len({identifier for identifier, _ in results}) == 40
    assert all(body == results[0][1] for _, body in results)
    assert vars(app.state.model_provider) == before
    assert "profile" not in app.state._state
    for name in payload["profile"]:
        assert name not in json.dumps(results) + caplog.text


def test_guidance_uses_estimated_not_reference_aqi():
    # Synthetic provider result ONLY for this boundary test; the genuine reference is 62.
    from app.schemas.prediction import AQIEstimate
    from tests.provider_fakes import RecordingProvider

    provider = RecordingProvider()
    provider.aqi_output = AQIEstimate(estimated_aqi=150.001, model_version="test-aqi-v1")
    with TestClient(create_app(Settings(_env_file=None), model_provider=provider)) as client:
        result = client.post(ADVISORIES, json={**BASE, "profile": profile_payload()}).json()
        assert result["aqi_category"] == "Unhealthy" and result["category_aqi"] == 151
        assert provider.calls[0][2] is None


@pytest.mark.parametrize(
    "field", ["health_vulnerability", "exposure_group", "model_bundle_version", "profile"]
)
def test_response_forbids_unsupported_legacy_fields(real_client, field):
    _, client = real_client
    result = client.post(ADVISORIES, json={**BASE, "profile": profile_payload()}).json()
    result[field] = {"test": "unsupported"}
    with pytest.raises(ValidationError):
        AdvisoryResponse.model_validate_json(json.dumps(result))


def test_failed_model_never_falls_back_to_reference_aqi(tmp_path):
    provider = A2AQIProvider(tmp_path / "missing.joblib")
    with TestClient(create_app(Settings(_env_file=None), model_provider=provider)) as client:
        response = client.post(ADVISORIES, json={**BASE, "profile": profile_payload()})
        assert (
            response.status_code == 503 and response.json()["error"]["code"] == "model_unavailable"
        )
        assert "recommendations" not in response.json()
