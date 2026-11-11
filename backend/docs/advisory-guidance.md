# How PHAS produces personalized guidance

PHAS runs the selected A2 AQI regressor, calibrated health classifier and exposure-persona clusterer
for an advisory using either a historical record or an AQI-history regression projection for
today/tomorrow. It then
applies small, deterministic guidance rules. The models provide
the AQI estimate and a separate descriptive profile assessment; they do **not** generate the advice.
The response identifies the advice distinction with `guidance_kind: rule_based_airnow` and a
separate `guidance_version: airnow-scenario-v1`.

## Data integrity and request flow

`PredictionService.advisory()` reuses the same validated AQI path as `/predictions/aqi`. Historical
dates select the genuine state/date and ten pollutant measurements, keep the original 17-feature
order, use the saved scaler/regressor, and validate the result and model version. The explicitly declared
nine profile fields are passed separately to Model 1; its probability and the predicted AQI are then
passed to Model 3. The downstream rule function receives the temporary profile and validated AQI
estimate, but does not read or modify the CSV, reference AQI, categories, alerts, model files or
dependency locks. Models and rules do not fetch web data at runtime.

Dates covered by the 2021–2026 dataset use their historical pollutant measurements and the
refreshed pollutant-based AQI regressor. Today's and tomorrow's AQI estimates use a separate
regression trained directly on available 2021–2026 daily AQI targets, with location and calendar
features. Same-calendar-day pollutant averages may be returned as context but are not model inputs.
The estimate has no reference AQI and does not use live measurements. Model 1, Model 3, and
guidance all consume the exact AQI estimate returned by the applicable AQI model. Model 1 remains
trained on separate health-survey data; the AQI dataset has no health-vulnerability labels.

`app/services/advisory.py` is the separate downstream rule layer. It receives the validated numeric
estimate and the temporary profile, then produces a new response. There is no profile database,
cache, inference history or logging of submitted values.

The separate `POST /api/v1/advisories/exposure` endpoint remains available for clients that need to
apply the same rules directly to a user-entered AQI exposure value. With
`include_model_assessment: true`, it also runs
Models 1 and 3; Model 2 is not run because the AQI value is user-supplied. By default, the route
remains rule-based and does not require the model provider. This separate scenario is not a measured
reading or forecast; the selected benchmark location is contextual only. It does not persist profile
details.
Metadata reports this path separately as `user_supplied_aqi_guidance`; the existing
`personalized_advisories` capability describes the model-enabled historical and today/tomorrow
AQI-history advisory path.

Model 1 predicts `VULNERABLE_HEALTH`, a self-reported fair/poor general-health outcome; it does not
predict pollution-caused harm or diagnose a condition. Model 3 was fitted on simulated
vulnerability/AQI combinations using latest AQI estimates rather than linked health/exposure outcomes. As Agglomerative
clustering has no native prediction method, new samples are assigned to the nearest fitted cluster
centroid. The resulting persona is descriptive, not a clinically validated risk estimate.

## Category selection for continuous estimates

The published AQI bands are integer ranges. PHAS uses `ceil(estimated_aqi)` **only** to choose a band:

| Guidance integer | Category |
| --- | --- |
| 0–50 | Good |
| 51–100 | Moderate |
| 101–150 | Unhealthy for Sensitive Groups |
| 151–200 | Unhealthy |
| 201–300 | Very Unhealthy |
| 301–500 | Hazardous |

For example, 50.0 stays Good, while 50.0001 becomes guidance integer 51 and Moderate. Similarly,
150.0001 enters Unhealthy. The original continuous estimate remains unchanged in `estimated_aqi`.
`category_aqi` and `category_method: ceiling` make this transformation visible.

Ceiling is a deliberate PHAS precautionary convention, **not** an EPA rule for rounding model
predictions. It avoids rounding a value just above a category cutoff back into the lower band.
It does not quantify uncertainty or make the estimate official AQI. Values below 0, above 500,
NaN or infinity are rejected, never clipped. Stored historical AQI/categories remain untouched.
The six labels and bands follow [EPA AirNow AQI Basics](https://www.airnow.gov/aqi/aqi-basics/).

## Profile factors and limits

The request still requires integer age 18–85 and the same eight strict boolean fields. This range
is retained for API compatibility; it is not a clinical eligibility threshold for the new rules.

| Input | How this rule set uses it | Evidence / limitation |
| --- | --- | --- |
| Asthma | Select sensitive-population precautions; add an existing breathing-care-plan reminder above AQI 100 | AirNow identifies lung disease, including asthma, for ozone and particle precautions |
| COPD | Select sensitive-population precautions; use the same non-prescriptive care-plan reminder | The particle guide explicitly includes COPD; this does not imply identical sensitivity to all pollutants |
| Heart disease | Select sensitive-population precautions and a symptom/medical-advice reminder above 100 | Particle guidance identifies heart disease; this is not an ozone-specific heart-risk claim |
| Age 65+ | Select older-adult precautions | EPA commonly groups older adults at 65+, while explicitly noting no sharp biological boundary |
| Sex, obesity, hypertension, diabetes, smoking | Validate, but do not change the rules | This limited policy assigns no invented score or equivalent sensitivity to these fields; it does not claim they are unrelated to pollution |

EPA discusses diabetes and other additional factors in its broader exposure evidence. This small
rule set intentionally does not estimate their individual effects or infer heart disease from them.
See [EPA Particle Pollution Exposure](https://www.epa.gov/pmcourse/particle-pollution-exposure).
A profile with none of the selected factors is not certified low-risk: unusual sensitivity, pregnancy,
outdoor work and other factors are not fully captured by this form. Multiple conditions do not
increase the AQI category, add risk percentages or duplicate advice.

The response gives only the broad applicable guidance audience (`sensitive_groups` or
`general_population`), not the submitted age, condition flags or a list of diagnosed conditions.
Guidance can still imply sensitivity, so the frontend must treat it as private and avoid persistence
or telemetry. `no-store` and safe error handling remain in place.

## Guidance rules and source mapping

The category activity rules are paraphrases of the 2023 EPA AirNow
[particle guide](https://www.airnow.gov/sites/default/files/2023-03/air-quality-guide-for-particle-pollution_0.pdf)
and [ozone guide](https://document.airnow.gov/air-quality-guide-for-ozone.pdf).
Both include all six categories. Their sensitive-population activity advice progresses from shorter,
gentler activity to avoiding outdoor exercise at the highest levels. Moderate guidance remains
conditional on unusual sensitivity; asthma alone is not treated as proof of unusual sensitivity.
The heart-symptom reminder comes from the particle guide; existing asthma-care-plan guidance appears
in both guides. PHAS does not prescribe or change medication. Indoor advice retains the sources'
warning about unsafe heat and the possibility of indoor pollution.

The user's supplied [2014 EPA brochure](https://www.airnow.gov/sites/default/files/2018-04/aqi_brochure_02_14_0.pdf)
provides the broader pollutant-specific context: lung disease/older adults for ozone, heart/lung
disease and older adults for particles, and different groups for other pollutants. Its concentration
breakpoints are not used to recalculate any historical data. The newer activity guides fill in the
Hazardous-category action guidance. All references were inspected on 26 October 2026.

The regressor supplies one overall historical index, **not a dominant-pollutant estimate**. PHAS
therefore applies a disclosed general ozone/particle precautionary scenario. It does not claim
that particulate pollution or ozone caused the selected day's AQI. It does not invent morning/evening
forecasts, city exposure, local emergency instructions or pollutant-specific exposure levels.
The 65+ convention and ceiling policy are application choices documented separately from EPA guidance.

All source titles/URLs are returned in `guidance_sources`. They are fixed references, not new datasets
or runtime web dependencies. Changes to wording, sources, thresholds or factor use should increment
the guidance version and rerun the rule and HTTP tests.

## Failure and verification behavior

Missing data still gives `503 data_unavailable`. A disabled/broken provider gives
`503 model_unavailable`. Invalid output or a mismatched model version is rejected before advice is
created. There is no fallback to reference AQI, static success, a synthetic provider or a different model.

Tests cover every boundary and its nearest floating-point value above, all six categories, 6,144
category/profile combinations, multiple conditions, ignored factors, strict input/output validation,
privacy and concurrent requests. High-category boundary tests use clearly synthetic unit inputs;
the genuine packaged regressor's historical predictions do not span all six categories.
Real HTTP tests use the actual model and unchanged numerical reference fixtures.

See [POST contracts](prediction-api.md) for the new response, [frontend handoff](frontend-integration.md)
for integration steps and [advisory verification](advisory-verification.md) for executed results.
