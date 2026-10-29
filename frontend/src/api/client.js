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
        granularity: "daily",
      });
      const history = await requestJson(
        `/api/v1/air-quality/${locationId}/history?${params}`,
        { signal },
      );
      return history.items.map((item) => ({
        date: item.period_start,
        daily_aqi: item.mean_aqi,
        min_aqi: item.min_aqi,
        max_aqi: item.max_aqi,
        sample_count: item.sample_count,
        state: name,
      }));
    }),
  );

  return histories.flat();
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
