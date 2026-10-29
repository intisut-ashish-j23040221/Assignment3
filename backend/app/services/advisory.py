"""Deterministic guidance downstream of AQI inference; never alters A2 data or features.

Source/rule mapping and deliberate limitations are documented in docs/advisory-guidance.md.
No classifier, clustering artifact, network request or submitted-profile storage is used here.
"""

from bisect import bisect_left
from math import ceil

from pydantic import TypeAdapter

from app.schemas.air_quality import Category
from app.schemas.prediction import (
    AdvisoryGuidance,
    AQIValue,
    ExposureAdvisoryRequest,
    ExposureAdvisoryResponse,
    GuidanceSource,
    HealthProfile,
)

GUIDANCE_VERSION = "airnow-scenario-v1"
AQI_ADAPTER = TypeAdapter(AQIValue)
CATEGORIES: tuple[Category, ...] = (
    "Good",
    "Moderate",
    "Unhealthy for Sensitive Groups",
    "Unhealthy",
    "Very Unhealthy",
    "Hazardous",
)
# PHAS policy: ceiling applies to category selection only, not to the predicted/stored AQI.
BOUNDS = (50, 100, 150, 200, 300)
SOURCES = (
    ("aqi-basics", "EPA AirNow: AQI Basics", "https://www.airnow.gov/aqi/aqi-basics/"),
    (
        "aqi-brochure",
        "EPA: A Guide to Air Quality and Your Health (2014)",
        "https://www.airnow.gov/sites/default/files/2018-04/aqi_brochure_02_14_0.pdf",
    ),
    (
        "particle-guide",
        "EPA AirNow: Air Quality Guide for Particle Pollution (2023)",
        "https://www.airnow.gov/sites/default/files/2023-03/air-quality-guide-for-particle-pollution_0.pdf",
    ),
    (
        "ozone-guide",
        "EPA AirNow: Air Quality Guide for Ozone (2023)",
        "https://document.airnow.gov/air-quality-guide-for-ozone.pdf",
    ),
    (
        "older-adults",
        "EPA: Particle Pollution Exposure",
        "https://www.epa.gov/pmcourse/particle-pollution-exposure",
    ),
)
ADVISORY_WARNINGS = (
    "Rule-based educational guidance for a historical scenario, not a diagnosis or a clinically "
    "validated individual risk prediction. Use current local guidance for real-world decisions.",
    "The dominant pollutant is unknown. These general ozone/particle precautions do not establish "
    "pollutant-specific exposure or equal sensitivity to every pollutant.",
    "Age 65 is a practical older-adult guidance threshold, not a biological risk boundary. "
    "Unusual sensitivity and other uncollected factors may matter at any age.",
    "Sex, obesity, hypertension, diabetes and smoking do not change these limited rules; "
    "this does not establish that these factors have no relationship to pollution risk.",
    "Category selection rounds upward only for guidance. This PHAS policy does not quantify model "
    "uncertainty, recalculate official AQI or validate the historical index.",
)
# Short paraphrases of the cited activity tables; no pollutant timing or exposure is invented.
GENERAL = (
    "This category does not call for an AQI-based restriction on usual outdoor activity.",
    "If you are unusually sensitive to air pollution, consider shorter, gentler outdoor activity.",
    "Consider shortening strenuous outdoor activity; sensitive populations need extra precautions.",
    "Reduce lengthy or strenuous outdoor activity and take more breaks.",
    (
        "Avoid lengthy or strenuous outdoor activity; "
        "move it to a safer indoor setting or another time."
    ),
    (
        "Avoid outdoor physical activity; use a safer indoor setting "
        "and follow local public-health guidance."
    ),
)
SENSITIVE = (
    GENERAL[0],
    GENERAL[1],
    "Choose shorter, gentler outdoor activity with frequent breaks.",
    "Avoid lengthy or strenuous outdoor activity; move it indoors or reschedule.",
    "Avoid outdoor physical activity; move it to a safer indoor setting or another time.",
    "Avoid outdoor physical activity. Stay in a safer indoor setting and keep activity low.",
)


def categorize_aqi(estimated_aqi: float) -> tuple[int, Category]:
    """Reject invalid numbers; use ceiling so a value just above a cutoff enters the next band."""
    value = AQI_ADAPTER.validate_python(estimated_aqi, strict=True)
    integer = ceil(value)
    return integer, CATEGORIES[bisect_left(BOUNDS, integer)]


def build_guidance(estimated_aqi: float, profile: HealthProfile) -> AdvisoryGuidance:
    category_aqi, category = categorize_aqi(estimated_aqi)
    index = bisect_left(BOUNDS, category_aqi)
    # Separate supported factors; never infer heart disease from hypertension or a numeric score.
    respiratory = profile.has_asthma or profile.has_copd
    sensitive = respiratory or profile.has_heart_disease or profile.age_years >= 65
    recommendations = [(SENSITIVE if sensitive else GENERAL)[index]]
    if index >= 2 and respiratory:
        recommendations.append(
            "Follow your existing clinician-agreed breathing care plan; this estimate does not "
            "change your treatment."
        )
    if index >= 2 and profile.has_heart_disease:
        recommendations.append(
            "Seek medical advice for concerning symptoms such as palpitations, breathlessness or "
            "unusual fatigue; an AQI estimate cannot assess their cause."
        )
    if index >= 3:
        recommendations.append(
            "Indoor air can also be polluted. Choose a cleaner, safely cooled place; do not stay "
            "in dangerous heat just to keep windows closed."
        )
    return AdvisoryGuidance(
        category_aqi=category_aqi,
        aqi_category=category,
        sensitivity_guidance="sensitive_groups" if sensitive else "general_population",
        recommendations=recommendations,
        guidance_version=GUIDANCE_VERSION,
        guidance_sources=[
            GuidanceSource(id=key, title=title, url=url) for key, title, url in SOURCES
        ],
    )


def build_exposure_advisory(request: ExposureAdvisoryRequest) -> ExposureAdvisoryResponse:
    guidance = build_guidance(request.daily_aqi_exposure, request.profile)
    return ExposureAdvisoryResponse(
        **guidance.model_dump(),
        location_id=request.location_id,
        exposure_aqi=request.daily_aqi_exposure,
        warnings=[
            "Guidance uses a user-entered AQI scenario; it is not a measured reading or forecast.",
            "Profile details are used for this request only and are not saved.",
            *ADVISORY_WARNINGS,
        ],
    )
