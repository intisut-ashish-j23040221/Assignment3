"""Verification commands must fail when a claimed privacy check fails."""

import pytest

from scripts.benchmark_api import check_privacy_probe


@pytest.mark.parametrize(
    "status,headers,body",
    [
        (200, {"cache-control": "no-store"}, {}),
        (422, {}, {}),
        (422, {"cache-control": "public"}, {}),
        (422, {"cache-control": "no-store"}, {"error": "SYNTHETIC-PRIVATE"}),
    ],
)
def test_privacy_benchmark_rejects_failed_checks(status, headers, body):
    with pytest.raises(RuntimeError, match="Privacy probe failed"):
        check_privacy_probe(status, headers, body, "SYNTHETIC-PRIVATE")


def test_privacy_benchmark_accepts_only_verified_result():
    assert check_privacy_probe(422, {"cache-control": "no-store"}, {}, "SYNTHETIC-PRIVATE") == {
        "status": 422,
        "private_text_in_error": False,
        "no_store": True,
    }
