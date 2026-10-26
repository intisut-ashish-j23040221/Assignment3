> Current interface: the provider supplies AQI only. Profile-aware guidance now runs downstream
> using documented AirNow rules. See [current contracts](prediction-api.md) and
> [guidance design](advisory-guidance.md). The original handoff below is historical evidence.

> Phase 3B update: the user authorized the supplied A2 artifacts as the trained-model baseline.
> A2AQIProvider implements the numerical AQI path. No Cheng Wei approval is inferred.
> ProviderMetadata now has supports_advisories (default true for existing full providers) and
> limitations. Ready AQI-only providers set supports_advisories=false and may omit exposure_groups.
> Public metadata reports actual operation availability; advisory requests fail explicitly.
> See phase3b-model-integration.md for the technical evidence and remaining handoff needs.
> The original Phase 3A handoff record below is retained for provenance.

# Cheng Wei model-provider handoff - Phase 3A

## Ownership and current state

Issac owns FastAPI, validation, genuine historical lookup, response assembly and contract tests.
Cheng Wei owns model selection/approval, artifact loading, feature preparation, inference,
postprocessing, reviewed exposure mapping and advice. Boon Pin owns React/D3; Ashish coordinates integration.

Phase 3A selects or loads no ML artifact. The only default provider is UnavailableModelProvider.
It returns no predictions or advice. The API infrastructure is ready for a later approved provider.

## Exact Python interface

Implement ModelProvider from app/inference/contracts.py:

~~~python
load() -> None
metadata() -> ProviderMetadata
predict_aqi(environment: EnvironmentInput) -> AQIEstimate
predict_advisory(profile: HealthProfile, environment: EnvironmentInput) -> AdvisoryResult
close() -> None
~~~

Use plain synchronous methods. load runs once during application lifespan; close runs once during
shutdown, including cleanup after partial initialization failures. Do not load on every request.
Construct the provider with its approved configuration; FastAPI does not select artifact paths for you.

The composition point is create_app(settings=..., model_provider=...). No router restructuring is
needed. Normal CLI startup deliberately keeps the unavailable provider until approved Phase 3B wiring.
For contract testing only, get_model_binding can be overridden with a test binding.

## EnvironmentInput: exact fields

| Field | Value / units |
| --- | --- |
| location_id | california, illinois, new-york or texas |
| state | California, Illinois, New York or Texas |
| date | Historical datetime.date from the selected record |
| NO2_CONC_PPB | Processed daily state mean, ppb |
| OZONE_CONC_PPM | Processed daily state mean, ppm |
| PM10_CONC_UGM3 | Processed daily state mean, ug/m3 |
| PM25_CONC_UGM3 | Processed daily state mean, ug/m3 |
| SO2_CONC_PPB | Processed daily state mean, ppb |
| NO2_MAX_PPB | Processed state maximum, ppb |
| OZONE_MAX_PPM | Processed state maximum, ppm |
| PM10_MAX_UGM3 | Processed state maximum, ug/m3 |
| PM25_MAX_UGM3 | Processed state maximum, ug/m3 |
| SO2_MAX_PPB | Processed state maximum, ppb |

The bridge does not pass DAILY_AQI, AQI_CATEGORY, HIGH_AQI_ALERT or reference_aqi.
Do not independently retrieve those targets as inference features.
Preserve the actual date and state. Do not use today's date, hard-code New York, estimate PM10
from PM2.5 or manufacture peak values.

Cheng Wei derives temporal/state features, aligns training feature order and applies the approved
serialized preprocessing pipeline. The initial A2 regressor had 17 inputs after engineering, but the
approved bundle must establish the actual authoritative feature definition. No artifact is assumed
definitive solely because it exists in the old archive.

EnvironmentInput and HealthProfile are frozen typed objects. Copy needed values into a local feature
structure instead of mutating them. HealthProfile contains the nine required fields documented in
prediction-api.md, with explicit booleans and age 18-85.

## Provider metadata

Return ProviderMetadata with:

- ready: strict boolean.
- aqi_model_version: identifier or null.
- bundle_version: identifier or null.
- exposure_groups: mapping of stable string IDs to reviewed text labels.

Ready=true requires both versions and a nonempty group mapping. Group IDs/labels must match those
returned in AdvisoryResult. The bridge does not choose clinical labels or assign raw cluster IDs.

The binding validates a metadata snapshot after load and keeps a shared lock for calls.
Failed load/metadata validation leaves the model unavailable. Runtime failures are reported per
request; real-provider recovery/reloading policy belongs to the approved integration phase.

Public metadata exposes status and the ready bundle version. Evaluation metrics remain null in
Phase 3A; do not populate them with conflicting report values or fabricated measurements.

## Result contracts

Return AQIEstimate with estimated_aqi and model_version.

Return AdvisoryResult with estimated_aqi, HealthVulnerability, ExposureGroup, recommendations
and model_bundle_version. HealthVulnerability requires probability and has the fixed target
self_reported_fair_or_poor_general_health. This must agree with the approved classifier's actual target.
Do not relabel another outcome as that target.

Use ordinary Python scalar/string/list values. Convert NumPy/pandas objects at the provider boundary.
AQI must be finite within 0-500, probability within 0-1, and recommendations nonblank plain text.
Out-of-range outputs are rejected, not silently clamped. Versions must equal initialized metadata.

The provider owns actual calibrated probability extraction, class interpretation, reviewed group
mapping and advice. The bridge provides no replacement formulas, clinical rules or stock advice.
AQI and advisory operations should use the same approved environmental pipeline for identical inputs.

## Exceptions and privacy

- Raise ModelUnavailableError if inference cannot run because the model is unavailable.
- Raise ProviderError for inference failures; unexpected exceptions are also sanitized.
- Do not rely on exception text reaching the client.
- Never log, persist, cache or retain submitted health profiles or per-user prediction history.
- Do not return HTML, complete input profiles, filesystem paths or raw model objects.
- Ensure close releases partially initialized resources without retaining request data.

Calls are serialized until thread safety is independently established. No throughput or real-model
latency claim has been verified in Phase 3A.

## Evidence required before Phase 3B acceptance

1. Explicitly approved bundle, constituent model classes, artifact checksums and provenance.
2. Exact Python/library versions and reproducible installation instructions for that bundle.
3. Ordered feature names, native units, state/date engineering and preprocessing/postprocessing rules.
4. Supported population/domain, positive class, classifier target and calibration interpretation.
5. Reviewed cluster/group mapping tied to the same artifact version, including advisory text.
6. At least two contrasting reference inputs and real expected outputs, with numerical tolerances.
7. Evidence of repeatability and agreement between standalone AQI and advisory environmental estimates.
8. Evaluation metrics tied to those exact artifacts, with the evaluation procedure and limitations.
9. Confirmation that the model estimates historical same-day AQI; no future forecasting claim without
   a separately validated causal forecast model and evaluation.

The current tests establish transport/contracts and input isolation using synthetic test-only outputs.
They do not validate any real model, clinical recommendation or forecast. Add real integration tests
only after the team approves Phase 3B.
