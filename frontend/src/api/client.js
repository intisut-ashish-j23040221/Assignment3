const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

const LOCATIONS = {
  California: "california",
  Illinois: "illinois",
  "New York": "new-york",
  Texas: "texas",
};

function getLocationId(location) {
  const locationId = LOCATIONS[location] || location;
  if (!Object.values(LOCATIONS).includes(locationId)) {
    throw new Error("Select one of the supported benchmark states.");
  }
  return locationId;
}

async function requestJson(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, options);
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("Unable to reach the FastAPI server. Check that it is running.");
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error(`The server returned an invalid response (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    const apiError = result?.error;
    const details = Array.isArray(apiError?.details)
      ? apiError.details.map(({ field, message }) => `${field}: ${message}`).join(" ")
      : "";
    throw new Error(
      [apiError?.message || `Request failed (HTTP ${response.status}).`, details]
        .filter(Boolean)
        .join(" "),
    );
  }

  return result;
}

function jsonOptions(body, signal) {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  };
}

export async function fetchLatestAQI(location, signal) {
  const locationId = getLocationId(location);
  return requestJson(`/api/v1/air-quality/${locationId}/latest`, { signal });
}

export async function fetchHistoricalAQI(location, startDate, endDate, signal) {
  const locations =
    location === "All 4 Benchmark States (Combined)"
      ? Object.entries(LOCATIONS)
      : [[location, getLocationId(location)]];

  const histories = await Promise.all(
    locations.map(async ([name, locationId]) => {
      const params = new URLSearchParams({
        start_date: startDate,
        end_date: endDate,
      });
      const history = await requestJson(
        `/api/v1/air-quality/${locationId}/records?${params}`,
        { signal },
      );
      return {
        items: history.items.map((item) => ({
          date: item.date,
          daily_aqi: item.aqi,
          aqi_category: item.category,
          pollutants: item.pollutants,
          pm25: item.pollutants.pm25.mean,
          o3: item.pollutants.o3.mean,
          data_kind: item.data_kind,
          model_version: item.model_version,
          reference_aqi: item.reference_aqi,
          baseline_sample_count: item.baseline_sample_count,
          high_aqi_alert: item.high_aqi_alert,
          state: name,
        })),
        projection_status: history.projection_status,
        warnings: history.warnings,
      };
    }),
  );

  return {
    items: histories.flatMap((history) => history.items),
    projection_status: histories.some((history) => history.projection_status === "unavailable")
      ? "unavailable"
      : histories.some((history) => history.projection_status === "ready")
        ? "ready"
        : "not_requested",
    warnings: [...new Set(histories.flatMap((history) => history.warnings))],
  };
}

export async function submitAqiPrediction(location, date, signal) {
  return requestJson(
    "/api/v1/predictions/aqi",
    jsonOptions({ location_id: getLocationId(location), date }, signal),
  );
}

export async function submitAdvisoryRequest(location, date, profile, signal) {
  return requestJson(
    "/api/v1/advisories",
    jsonOptions({ location_id: getLocationId(location), date, profile }, signal),
  );
}

export async function submitExposureAdvisoryRequest(location, exposure, profile, signal) {
  return requestJson(
    "/api/v1/advisories/exposure",
    jsonOptions({
      location_id: getLocationId(location),
      daily_aqi_exposure: exposure,
      profile,
      include_model_assessment: true,
    }, signal),
  );
}
