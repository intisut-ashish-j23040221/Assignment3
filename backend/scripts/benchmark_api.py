"""Measure real local Uvicorn/A2 HTTP performance; uses only the standard library.

The child runs the configured application factory in a fresh interpreter. Request latencies include
HTTP transfer and JSON parsing. Workload is closed-loop with one persistent connection per worker.
This is a local measurement, not a deployment capacity/SLO claim. No test provider is used.
"""

import argparse
import http.client
import json
import math
import os
import platform
import socket
import statistics
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
AQI = "/api/v1/predictions/aqi"
ORIGIN = "http://localhost:5173"
CHILD_PROGRAM = """
import sys, threading, time, uvicorn
from pathlib import Path
server = uvicorn.Server(uvicorn.Config(
    'app.main:create_app', factory=True, host='127.0.0.1', port=int(sys.argv[1]),
    access_log=False, log_level='warning', lifespan='on', ws='none',
))
def stop():
    # Use a polled empty marker: blocking stdin control stalled HTTP in the Windows harness.
    marker = Path(sys.argv[2])
    while not marker.exists():
        time.sleep(.05)
    server.should_exit = True
threading.Thread(target=stop, daemon=True).start()
server.run()
"""


def percentile(values, fraction):
    ordered = sorted(values)
    position = (len(ordered) - 1) * fraction
    lower = math.floor(position)
    upper = math.ceil(position)
    return ordered[lower] + (ordered[upper] - ordered[lower]) * (position - lower)


def distribution(values):
    return {
        "min_ms": min(values),
        "mean_ms": statistics.fmean(values),
        "p50_ms": percentile(values, 0.5),
        "p95_ms": percentile(values, 0.95),
        "p99_ms": percentile(values, 0.99),
        "max_ms": max(values),
    }


def exchange(connection, method, path, body=None):
    headers = {"Origin": ORIGIN}
    encoded = None if body is None else json.dumps(body).encode("utf-8")
    if encoded is not None:
        headers["Content-Type"] = "application/json"
    started = time.perf_counter()
    connection.request(method, path, body=encoded, headers=headers)
    response = connection.getresponse()
    raw = response.read()
    result = json.loads(raw) if "json" in response.getheader("Content-Type", "") else None
    elapsed = (time.perf_counter() - started) * 1000
    return (
        response.status,
        {key.lower(): value for key, value in response.getheaders()},
        result,
        elapsed,
        len(raw),
    )


@contextmanager
def server(python):
    (ROOT / ".cache").mkdir(exist_ok=True)
    with socket.socket() as reservation:
        reservation.bind(("127.0.0.1", 0))
        port = reservation.getsockname()[1]
    environment = os.environ.copy()
    environment["PHAS_MODEL_PROVIDER"] = "a2_aqi"
    with tempfile.TemporaryFile(mode="w+", encoding="utf-8", dir=ROOT / ".cache") as log:
        started = time.perf_counter()
        marker = ROOT / ".cache" / ("benchmark-stop-" + uuid4().hex)
        process = subprocess.Popen(
            [str(python), "-c", CHILD_PROGRAM, str(port), str(marker)],
            cwd=ROOT,
            env=environment,
            stdin=subprocess.DEVNULL,
            stdout=log,
            stderr=log,
            text=True,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        information = {"graceful_shutdown": False}
        try:
            deadline = time.monotonic() + 45
            while True:
                connection = http.client.HTTPConnection("127.0.0.1", port, timeout=1)
                try:
                    status, _, body, _, _ = exchange(connection, "GET", "/health/ready")
                    if status != 200 or body["models"] != "ready":
                        raise RuntimeError("Configured A2 service failed readiness.")
                    information["startup_ms"] = (time.perf_counter() - started) * 1000
                    break
                except (OSError, http.client.HTTPException):
                    if process.poll() is not None or time.monotonic() > deadline:
                        raise RuntimeError("Uvicorn did not become ready.") from None
                    time.sleep(0.05)
                finally:
                    connection.close()
            yield port, information
        finally:
            if process.poll() is None:
                marker.touch()
                try:
                    process.wait(timeout=10)
                    information["graceful_shutdown"] = process.returncode == 0
                except subprocess.TimeoutExpired:
                    process.terminate()
                    process.wait(timeout=5)
            marker.unlink(missing_ok=True)
            log.seek(0)
            information["server_log"] = log.read()
            if "startup_ms" not in information:
                print(information["server_log"], file=sys.stderr)


def measure_aqi(port, reference, concurrency, requests, seen_ids):
    local = threading.local()
    connections = []
    lock = threading.Lock()

    def request(index):
        if not hasattr(local, "connection"):
            local.connection = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
            with lock:
                connections.append(local.connection)
        case = reference[index % len(reference)]
        status, headers, body, elapsed, size = exchange(
            local.connection,
            "POST",
            AQI,
            {
                "location_id": case["state"].lower().replace(" ", "-"),
                "date": case["date"],
            },
        )
        if (
            status != 200
            or abs(body["estimated_aqi"] - case["prediction"]) > 1e-9
            or body["reference_aqi"] != case["reference_aqi"]
            or headers.get("cache-control") != "no-store"
            or headers.get("access-control-allow-origin") != ORIGIN
            or body["is_live"] is not False
        ):
            raise RuntimeError("Real AQI HTTP contract/numerical check failed.")
        return elapsed, headers["x-request-id"], size

    started = time.perf_counter()
    try:
        with ThreadPoolExecutor(max_workers=concurrency) as executor:
            results = list(executor.map(request, range(requests)))
    finally:
        for client in connections:
            client.close()
    duration = time.perf_counter() - started
    ids = {result[1] for result in results}
    if len(ids) != requests or seen_ids.intersection(ids):
        raise RuntimeError("Request IDs were not unique.")
    seen_ids.update(ids)
    return {
        "concurrency": concurrency,
        "requests": requests,
        "failures": 0,
        "duration_seconds": duration,
        "requests_per_second": requests / duration,
        "response_bytes": results[0][2],
        **distribution([result[0] for result in results]),
    }


def check_privacy_probe(status, headers, body, sentinel):
    """Fail the command if redaction or no-store regresses; never merely record a failed check."""
    if status != 422 or sentinel in json.dumps(body) or headers.get("cache-control") != "no-store":
        raise RuntimeError("Privacy probe failed validation, redaction or no-store checks.")
    return {"status": status, "private_text_in_error": False, "no_store": True}


def benchmark(python, startup_runs, requests, levels):
    reference = json.loads((ROOT / "tests/fixtures/latest_aqi_reference.json").read_text())["cases"]
    report = {
        "measurement": "Actual local HTTP with real A2 inference",
        "python": str(python),
        "host": {
            "platform": platform.platform(),
            "machine": platform.machine(),
            "logical_cpus": os.cpu_count(),
        },
        "method": {
            "startup": (
                "Fresh Python interpreter/Uvicorn factory to ready HTTP; "
                "OS caches not cleared; 1s probe timeout + 50ms retry delay"
            ),
            "latency": (
                "perf_counter; HTTP transfer and JSON parsing included; "
                "closed-loop workers; keepalive"
            ),
            "advice": (
                "AQI-only timing workload; downstream advisory guidance is verified separately"
            ),
        },
        "startup_runs": [],
        "aqi_scenarios": [],
    }
    seen_ids = set()
    for run in range(startup_runs):
        with server(python) as (port, information):
            if run == startup_runs - 1:
                connection = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
                for index in range(16):
                    case = reference[index % len(reference)]
                    status, _, _, _, _ = exchange(
                        connection,
                        "POST",
                        AQI,
                        {
                            "location_id": case["state"].lower().replace(" ", "-"),
                            "date": case["date"],
                        },
                    )
                    if status != 200:
                        raise RuntimeError("AQI warmup failed.")
                for concurrency in levels:
                    report["aqi_scenarios"].append(
                        measure_aqi(port, reference, concurrency, requests, seen_ids)
                    )
                report["get_scenarios"] = []
                for path in [
                    "/api/v1/metadata",
                    "/api/v1/air-quality/california/history?start_date=2021-01-01&end_date=2023-12-31&granularity=daily",
                ]:
                    values = []
                    sizes = []
                    for _ in range(20):
                        status, _, body, elapsed, size = exchange(connection, "GET", path)
                        if status != 200:
                            raise RuntimeError("GET workload failed.")
                        values.append(elapsed)
                        sizes.append(size)
                    report["get_scenarios"].append(
                        {
                            "path": path,
                            "requests": 20,
                            "failures": 0,
                            "response_bytes": max(sizes),
                            **distribution(values),
                        }
                    )
                # This profile comes from an explicitly synthetic numerical test fixture.
                fixture = json.loads(
                    (ROOT / "tests/fixtures/latest_health_cluster_reference.json").read_text()
                )["cases"][0]["profile"]
                profile = {
                    key.lower(): int(value) if key == "AGE_YEARS" else bool(value)
                    for key, value in fixture.items()
                }
                sentinel = "PRIVATE-HEALTH-BENCHMARK-TEST"
                profile[sentinel] = sentinel
                status, headers, body, _, _ = exchange(
                    connection,
                    "POST",
                    "/api/v1/advisories?test=" + sentinel,
                    {
                        "location_id": "california",
                        "date": "2021-01-01",
                        "profile": profile,
                    },
                )
                report["privacy_probe"] = check_privacy_probe(status, headers, body, sentinel)
                connection.close()
        if not information["graceful_shutdown"]:
            raise RuntimeError("Uvicorn did not shut down gracefully.")
        log = information.pop("server_log")
        if "PRIVATE-HEALTH-BENCHMARK-TEST" in log:
            raise RuntimeError("Private test text escaped to server logs.")
        information["private_test_text_in_logs"] = False
        report["startup_runs"].append(information)
    report["startup_summary"] = distribution(
        [item["startup_ms"] for item in report["startup_runs"]]
    )
    report["verified_aqi_requests"] = sum(item["requests"] for item in report["aqi_scenarios"])
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--python", type=Path, default=Path(sys.executable))
    parser.add_argument("--startup-runs", type=int, default=3)
    parser.add_argument("--requests", type=int, default=64, help="Requests per concurrency level")
    parser.add_argument("--concurrency", type=int, nargs="+", default=[1, 4, 8, 16])
    parser.add_argument("--output", type=Path, default=ROOT / ".cache/performance.json")
    arguments = parser.parse_args()
    if (
        arguments.startup_runs < 1
        or arguments.requests < 8
        or any(level < 1 for level in arguments.concurrency)
    ):
        parser.error("Use positive startup/concurrency counts and at least eight requests.")
    result = benchmark(
        arguments.python, arguments.startup_runs, arguments.requests, arguments.concurrency
    )
    arguments.output.parent.mkdir(parents=True, exist_ok=True)
    arguments.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, indent=2))
