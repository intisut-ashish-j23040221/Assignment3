# Historical dataset provenance and quality

## Original source and unchanged packaged copy

- Original archive: %USERPROFILE%\Downloads\Assignment-2-BoonPin_DataProcessing (4).zip
- Archive member: Assignment-2-BoonPin_DataProcessing/processed_data/processed_daily_aqi_2021_2023.csv
- Processing notebook in that archive: Assignment-2-BoonPin_DataProcessing/AQI_2021_2023.ipynb
- Packaged copy: backend/assets/data/processed_daily_aqi_2021_2023.csv
- Machine-readable provenance: backend/assets/data/provenance.json

Archive SHA-256:
0373f8823a207b7abe5063cea17ddd007558f61be6a57b0bfc25ac24ab570ba9

CSV SHA-256:
d0a763def0b9493b912bb8de4f70963c7aa429d8948a97843cca18193144ca24

The 649,401 CSV bytes were copied directly from the archive without rewriting, cleaning,
rounding, re-encoding or line-ending conversion. The packaged copy was compared with the archive
member after implementation. backend/.gitattributes disables text conversion for this specific CSV,
so Windows Git checkout settings do not invalidate its checksum.

The ZIP is a provenance source; it is not required at runtime. Do not package the entire A2 repository.
The manifest records the original Downloads location using the portable %USERPROFILE% placeholder;
it is a provenance reference, not a runtime path. Personal directory names were removed during the
final handoff audit. Archive/member names and all data/model checksums remain unchanged.
HTTP metadata omits the local source location.
Version identifiers are sha256:<CSV SHA-256>.

## Verified schema

CSV storage is textual; the service parses these explicit logical types.

| Original column | Parsed type | Unit / meaning |
| --- | --- | --- |
| STATE | string | US state, canonical public ID supplied by the manifest |
| DATE | date | Local source date in YYYY-MM-DD, with no invented time zone/time |
| NO2_CONC_PPB | float | ppb, processed state mean |
| OZONE_CONC_PPM | float | ppm, processed state mean |
| PM10_CONC_UGM3 | float | ug/m3, processed state mean |
| PM25_CONC_UGM3 | float | ug/m3, processed state mean |
| SO2_CONC_PPB | float | ppb, processed state mean |
| NO2_MAX_PPB | float | ppb, processed state maximum |
| OZONE_MAX_PPM | float | ppm, processed state maximum |
| PM10_MAX_UGM3 | float | ug/m3, processed state maximum |
| PM25_MAX_UGM3 | float | ug/m3, processed state maximum |
| SO2_MAX_PPB | float | ppb, processed state maximum |
| DAILY_AQI | integer | Project-derived EPA-style index, not a concentration |
| AQI_CATEGORY | string | Stored category, checked against the A2 rules |
| HIGH_AQI_ALERT | integer in CSV, boolean in API | 1 exactly when DAILY_AQI > 100 |

The units above are established by the supplied column names and notebook mappings.
They are not independently verified against absent raw EPA records.

## Verified coverage and quality

| State | API ID | Rows | Inclusive coverage | Missing dates |
| --- | --- | --- | --- | --- |
| California | california | 1,095 | 2021-01-01 to 2023-12-31 | 0 |
| Illinois | illinois | 1,095 | 2021-01-01 to 2023-12-31 | 0 |
| New York | new-york | 1,095 | 2021-01-01 to 2023-12-31 | 0 |
| Texas | texas | 1,095 | 2021-01-01 to 2023-12-31 | 0 |

Total: 4,380 rows and 15 columns. Observed AQI range: 21 to 187.

Checked: no missing cells, duplicate state/date keys, invalid dates, unknown states,
nonfinite/negative concentrations, means greater than corresponding maxima, out-of-scale AQI,
mismatched categories or inconsistent binary alerts.

Category counts:
Good 1,629; Moderate 1,968; Unhealthy for Sensitive Groups 531; Unhealthy 252;
Very Unhealthy 0; Hazardous 0.

These are processed-file checks, not certification of scientific accuracy or completeness of raw data.

## Preprocessing limitations found in the notebook

1. Negative concentrations are clipped and pollutant values are capped at Q3 + 3*IQR.
   Peaks and distribution tails therefore differ from untouched observations.
2. Monitor measurements are aggregated into state/date/pollutant means and maxima.
   A state aggregate is not a city/station reading.
3. Missing values are forward-filled then backward-filled within each state.
   Per-cell imputation flags are absent. Backward filling is not a causal forecasting technique.
4. DAILY_AQI is derived by notebook functions, using EPA-style concentration breakpoints,
   including revised PM2.5 breakpoints. Category labels come from that derived index.
5. Raw source datasets and full averaging-period provenance are absent.
   Reproduction and official AQI compliance have not been independently established.
6. No hourly series, weather inputs, CO column, current observation or future forecast is available.

The backend does not rerun preprocessing. Cheng Wei owns model interpretation and preprocessing changes.

## Runtime checks and failure behavior

On lifespan startup, the backend parses the provenance manifest, reads the configured CSV once,
checks its SHA-256, validates its exact header and all rows, and checks manifest counts/coverage.
It then publishes an immutable state-indexed collection of actual dated records.

If validation fails, there is no substitute dataset. Data routes return a safe 503 error;
liveness remains available. Metadata exposes unavailable status and no verified counts/quality when
the CSV fails but provenance remains readable. Missing/invalid provenance itself returns 503.

A custom PHAS_DATA_PATH may relocate an identical CSV. It must still match the approved checksum.
Changing the dataset requires a separately reviewed provenance update and rerunning all checks.

## Test fixture boundary

Synthetic records are generated only by explicitly named helpers in tests/test_historical_data.py.
They are written under pytest temporary directories, with SYNTHETIC-TEST-FIXTURE identifiers.
They exercise gaps/corruption/validation and never replace the packaged runtime asset.
Actual-record and HTTP tests use the genuine packaged CSV with its fixed approved checksum.
