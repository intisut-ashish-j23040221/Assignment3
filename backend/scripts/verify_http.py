r"""Verify the real model-enabled API over local HTTP; fail on any contract regression.

Run from backend: .\.venv-model\Scripts\python.exe scripts/verify_http.py
Uses synthetic Swagger profile examples only; never stores submitted profiles or raw server logs.
"""

import argparse
import http.client
import json
import math
import sys
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path

from benchmark_api import ORIGIN, ROOT, check_privacy_probe, distribution, exchange, server

AQI = "/api/v1/predictions/aqi"
ADVISORY = "/api/v1/advisories"
EXPOSURE = "/api/v1/advisories/exposure"
BASE = {"location_id": "california", "date": "2021-01-01"}
PRIVATE = "SYNTHETIC-PRIVATE-HTTP-CHECK"


def require(condition, message):
    # Explicit exceptions keep checks active even when Python is run with -O.
    if not condition:
        raise RuntimeError(message)


def verify():
    report = {"checks": {}, "profiles": "Synthetic Swagger examples; input values not retained"}
    with server(Path(sys.executable)) as (port, information):
        connection = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
        identifiers = set()

        def check(name, method, path, expected=200, payload=None):
            status, headers, body, elapsed, _ = exchange(connection, method, path, payload)
            require(status == expected, f"Unexpected status for {name}: {status}")
            require(headers.get("access-control-allow-origin") == ORIGIN, f"CORS failed: {name}")
            identifier = headers.get("x-request-id")
            require(identifier and identifier not in identifiers, f"Request ID failed: {name}")
            identifiers.add(identifier)
            if method == "POST":
                require(headers.get("cache-control") == "no-store", f"Caching failed: {name}")
            if status >= 400:
                require(body["error"]["request_id"] == identifier, f"Error ID failed: {name}")
            require(PRIVATE not in json.dumps(body), f"Private text reflected: {name}")
            report["checks"][name] = {"status": status, "elapsed_ms": elapsed}
            return body, headers

        try:
            for name, path in {
                "live": "/health/live",
                "ready": "/health/ready",
                "locations": "/api/v1/locations",
                "latest": "/api/v1/air-quality/california/latest",
                "metadata": "/api/v1/metadata",
                "history": "/api/v1/air-quality/california/history?start_date=2021-12-30"
                "&end_date=2022-01-01&granularity=monthly",
                "docs": "/docs",
            }.items():
                body, _ = check(name, "GET", path)
                if name == "history":
                    require(body["summary"]["sample_count"] == 3, "Historical filtering failed")
                    require(body["summary"]["mean_aqi"] == 146 / 3, "Aggregation failed")
                if name == "metadata":
                    require(body["capabilities"]["personalized_advisories"], "Advisory disabled")
                    require(
                        body["models"]["aqi_model_version"] == "a2-gb-eaee2e56effc3b3",
                        "Unexpected AQI model version",
                    )
                    require(
                        body["models"]["vulnerability_model_version"]
                        == "a2-gbc-isotonic-9a84107e8c73",
                        "Unexpected health model version",
                    )
                    require(
                        body["models"]["persona_model_version"] == "a2-agglomerative-77dcd2138c63",
                        "Unexpected persona model version",
                    )
            spec, _ = check("openapi", "GET", "/openapi.json")
            require(len(spec["paths"]) == 10, "Unexpected API paths")
            for path in (AQI, ADVISORY, EXPOSURE):
                require("413" in spec["paths"][path]["post"]["responses"], "413 undocumented")
            profile = spec["components"]["schemas"]["AdvisoryRequest"]["examples"][0]["profile"]
            prediction, _ = check("aqi", "POST", AQI, payload=BASE)
            advice, _ = check("advisory", "POST", ADVISORY, payload={**BASE, "profile": profile})
            require(abs(prediction["estimated_aqi"] - 61.98191987741626) <= 1e-9, "AQI changed")
            require(advice["estimated_aqi"] == prediction["estimated_aqi"], "Advisory AQI changed")
            require(advice["aqi_category"] == "Moderate", "Unexpected advisory category")
            require(
                advice["model_assessment"]["health_vulnerability"]["target"] == "VULNERABLE_HEALTH",
                "Health model target changed",
            )
            require(
                advice["model_assessment"]["exposure_persona"]["assignment_method"]
                == "nearest_cluster_centroid",
                "Persona assignment method changed",
            )
            require(not set(profile) & advice.keys(), "Profile echoed")
            report["genuine_response"] = advice
            exposure, _ = check(
                "exposure_model_assessment",
                "POST",
                EXPOSURE,
                payload={
                    "location_id": "california",
                    "daily_aqi_exposure": 75,
                    "include_model_assessment": True,
                    "profile": profile,
                },
            )
            require(exposure["exposure_aqi"] == 75, "User AQI scenario changed")
            require(
                exposure["model_assessment"]["health_vulnerability"]["target"]
                == "VULNERABLE_HEALTH",
                "Exposure assessment missing",
            )
            require(
                "Model 2 is not used" in " ".join(exposure["warnings"]),
                "User-entered AQI model limitation missing",
            )
            require(not set(profile) & exposure.keys(), "Exposure profile echoed")
            for name, patch in [
                ("invalid_age", {"age_years": 17}),
                ("invalid_bool", {"has_copd": 1}),
            ]:
                check(name, "POST", ADVISORY, 422, {**BASE, "profile": {**profile, **patch}})
            private, headers = check(
                "private_extra",
                "POST",
                ADVISORY + "?probe=" + PRIVATE,
                422,
                {**BASE, "profile": {**profile, PRIVATE: PRIVATE}},
            )
            report["privacy_probe"] = check_privacy_probe(422, headers, private, PRIVATE)
            check("unknown_location", "POST", AQI, 404, {**BASE, "location_id": "unknown"})
            check("uncovered_date", "POST", AQI, 422, {**BASE, "date": "2020-12-31"})

            # Chunked input verifies that the limit does not depend on Content-Length.
            for path in (AQI, ADVISORY, EXPOSURE):
                for chunked in (False, True):
                    large = (PRIVATE + " " * 65536).encode()
                    content = iter([large[:32000], large[32000:]]) if chunked else large
                    connection.request(
                        "POST",
                        path,
                        body=content,
                        headers={"Content-Type": "application/json", "Origin": ORIGIN},
                        encode_chunked=chunked,
                    )
                    response = connection.getresponse()
                    body = json.loads(response.read())
                    require(
                        response.status == 413,
                        f"Oversized body not rejected: {path}, chunked={chunked}, "
                        f"status={response.status}",
                    )
                    require(body["error"]["code"] == "request_too_large", "Unsafe limit error")
                    require(PRIVATE not in json.dumps(body), "Private body reflected")
                    require(response.getheader("Cache-Control") == "no-store", "413 cached")
                    require(response.getheader("Access-Control-Allow-Origin") == ORIGIN, "413 CORS")
                    require(
                        body["error"]["request_id"] == response.getheader("X-Request-ID"), "413 ID"
                    )
                    name = (
                        f"oversized_{path.rsplit('/', 1)[-1]}_{'chunked' if chunked else 'length'}"
                    )
                    report["checks"][name] = {"status": response.status}
                    check("recovery_" + name, "POST", AQI, payload=BASE)

            connection.request(
                "OPTIONS",
                ADVISORY,
                headers={
                    "Origin": ORIGIN,
                    "Access-Control-Request-Method": "POST",
                    "Access-Control-Request-Headers": "content-type",
                },
            )
            response = connection.getresponse()
            response.read()
            require(response.status == 200, "Browser preflight failed")
            report["checks"]["preflight"] = {"status": response.status}

            reference_document = json.loads(
                (ROOT / "tests/fixtures/latest_aqi_reference.json").read_text()
            )
            references = reference_document["cases"]

            def concurrent(index):
                case = references[index % len(references)]
                selected = {
                    "location_id": case["state"].lower().replace(" ", "-"),
                    "date": case["date"],
                }
                selected_profile = {
                    **profile,
                    "has_asthma": bool(index % 2),
                    "age_years": 65 if index % 3 == 0 else 42,
                }
                with closing(http.client.HTTPConnection("127.0.0.1", port, timeout=10)) as worker:
                    path = ADVISORY if index % 2 else AQI
                    payload = (
                        {**selected, "profile": selected_profile} if path == ADVISORY else selected
                    )
                    status, headers, body, elapsed, _ = exchange(worker, "POST", path, payload)
                require(status == 200, "Concurrent inference failed")
                require(
                    abs(body["estimated_aqi"] - case["prediction"]) <= 1e-9, "Numerical regression"
                )
                require(body["is_live"] is False, "Historical label missing")
                require(headers.get("cache-control") == "no-store", "Concurrent response cached")
                if path == ADVISORY:
                    require(
                        body["category_aqi"] == math.ceil(case["prediction"]), "Category changed"
                    )
                    require(body["guidance_kind"] == "rule_based_airnow", "Guidance kind changed")
                return headers["x-request-id"], elapsed

            with ThreadPoolExecutor(max_workers=8) as pool:
                results = list(pool.map(concurrent, range(80)))
            ids = {item[0] for item in results}
            require(len(ids) == 80 and not identifiers.intersection(ids), "Concurrent IDs repeated")
            report["concurrency"] = {
                "requests": 80,
                "workers": 8,
                "failures": 0,
                "workload": "40 AQI and 40 advisory requests using genuine numerical anchors",
                **distribution([item[1] for item in results]),
            }
        finally:
            connection.close()
    require(information["graceful_shutdown"], "Uvicorn did not shut down cleanly")
    log = information.pop("server_log")
    require(PRIVATE not in log and not any(key in log for key in profile), "Profile text in logs")
    report["startup_and_shutdown"] = information
    report["private_profile_fields_or_marker_in_logs"] = False
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / ".cache/http-verification.json")
    args = parser.parse_args()
    result = verify()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(
        json.dumps(
            {"checks": len(result["checks"]), "concurrency": result["concurrency"]}, indent=2
        )
    )
