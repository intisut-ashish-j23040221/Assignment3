# Historical dataset provenance and quality

## Active dataset

- Source file: `data_clean/2021-2026_data/processed_latest_2021-2026.csv`
- Source SHA-256: `d908d616e524e476e51ced6c5ec9354d277c1cf1db12504a704c4cf1e1f6074f`
- Processing notebook: `data_clean/AQI_2021_2023.ipynb`
- Packaged processed copy: `backend/assets/data/processed_daily_aqi_2021_2026.csv`
- Packaged CSV SHA-256: `ce2791851b01ea9e5528d3c936e0791109c5995b30c7c391a4a2d127a21edcca`
- Machine-readable provenance: `backend/assets/data/provenance.json`

The backend uses the processed copy and verifies its exact checksum at startup. The former
2021–2023 CSV remains available as a historical artifact but is no longer the default runtime
dataset. HTTP metadata exposes the active source filename and checksums, not local filesystem paths.

## Schema and coverage

The processed CSV has 7,844 rows and 15 columns, representing California, Illinois, New York and
Texas from 2021 through partial 2026. Each row is a state/date aggregate with pollutant means,
peaks, project-derived AQI, category and alert.

| State | API ID | Rows | Inclusive coverage | Missing dates |
| --- | --- | ---: | --- | ---: |
| California | california | 1,977 | 2021-01-01 to 2026-05-31 | 0 |
| Illinois | illinois | 1,946 | 2021-01-01 to 2026-04-30 | 0 |
| New York | new-york | 1,977 | 2021-01-01 to 2026-05-31 | 0 |
| Texas | texas | 1,944 | 2021-01-01 to 2026-04-30 | 2 |

Texas has no processed rows for 2026-04-06 and 2026-04-07. These dates remain absent; the API
does not fabricate historical records. The observed AQI range is 20–179.

Checked: no missing cells, duplicate state/date keys, invalid dates, unknown states,
nonfinite/negative concentrations, means greater than corresponding maxima, out-of-scale AQI,
mismatched categories or inconsistent binary alerts.

Category counts:
Good 3,026; Moderate 3,488; Unhealthy for Sensitive Groups 887; Unhealthy 443;
Very Unhealthy 0; Hazardous 0.

These are processed-file checks, not certification of scientific accuracy or completeness of the
raw observations.

## Preprocessing limitations

1. Negative concentrations are clipped and pollutant values are capped at Q3 + 3*IQR.
   Peaks and distribution tails therefore differ from untouched observations.
2. Monitor measurements are aggregated into state/date/pollutant means and maxima.
   A state aggregate is not a city/station reading.
3. Missing measurements are forward-filled then backward-filled within each state during
   preprocessing. Per-cell imputation flags are absent; backward filling is not causal.
4. `DAILY_AQI` is derived using EPA-style breakpoints, including revised PM2.5 breakpoints. It is
   project-derived and not independently certified as official EPA AQI.
5. Raw averaging-period provenance and source observations are not independently validated.
6. There are no hourly measurements, weather inputs, CO readings, current observations or
   validated future forecasts.

## Model-training relationship

The AQI regressor and exposure-persona clusterer are retrained from the active 2021–2026 processed
CSV. The AQI regressor uses ten pollutant values plus state/calendar features to estimate the
same-day project-derived AQI. A chronological 2026 holdout is recorded in
`backend/assets/models/provenance.json`.

The health-vulnerability classifier is intentionally retained from the existing selected model
bundle. It predicts the separate self-reported health-survey target from nine health-profile
features; pollutant/AQI rows cannot train that target. The exposure-persona clusterer is retrained
using latest AQI model outputs and simulated vulnerability probabilities, so its personas remain
descriptive and not clinically validated.

The separate Random Forest AQI-history regression used for today/tomorrow projections is fitted at
backend startup from all available actual AQI rows. It uses location and calendar features, not
pollutant inputs, and is not the pollutant-based same-day regressor.

## Runtime checks and failure behavior

On lifespan startup, the backend parses provenance, reads the configured CSV once, checks its
SHA-256, validates the exact schema and rows, and checks manifest counts/coverage. It then
publishes an immutable state-indexed collection of actual dated records.

If validation fails, there is no substitute dataset. Data routes return a safe 503 error;
liveness remains available. Metadata exposes unavailable status and no verified counts/quality when
the CSV fails but provenance remains readable. Missing/invalid provenance itself returns 503.

A custom `PHAS_DATA_PATH` may relocate an identical CSV. It must still match the approved checksum.
Changing the dataset requires a separately reviewed provenance update and rerunning all checks.

## Test fixture boundary

Synthetic records are generated only by explicitly named helpers in `backend/tests`. They are
written under pytest temporary directories, with `SYNTHETIC-TEST-FIXTURE` identifiers. They
exercise gaps/corruption/validation and never replace the packaged runtime asset. Actual-record and
HTTP tests use the packaged CSV with its fixed approved checksum.
