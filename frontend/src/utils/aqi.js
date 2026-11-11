// frontend/src/utils/aqi.js
/**
 * US EPA Air Quality Index (AQI) Reference Scale, Breakpoint Tables,
 * and Piecewise Linear Interpolation Equations.
 * Fully aligned with EPA-454/B-24-002 Technical Assistance Document.
 */

export const EPA_AQI_CATEGORIES = [
  { label: "Good", range: "0–50", min: 0, max: 50, bg: "#9EFF91", text: "#000000", weight: "font-normal", guidance: "Air quality is satisfactory; minimal or no risk." },
  { label: "Moderate", range: "51–100", min: 51, max: 100, bg: "#FFC905", text: "#000000", weight: "font-normal", guidance: "Acceptable air quality; sensitive individuals should consider limiting prolonged exertion." },
  { label: "Unhealthy for Sensitive Groups", range: "101–150", min: 101, max: 150, bg: "#FF8205", text: "#000000", weight: "font-semibold", guidance: "Members of sensitive groups (e.g., asthma) may experience health effects." },
  { label: "Unhealthy", range: "151–200", min: 151, max: 200, bg: "#AD1A00", text: "#FFFFFF", weight: "font-semibold", guidance: "Everyone may begin to experience health effects; sensitive groups experience more serious effects." },
  { label: "Very Unhealthy", range: "201–300", min: 201, max: 300, bg: "#890997", text: "#FFFFFF", weight: "font-bold", guidance: "Health alert: risk of health effects is increased for everyone." },
  { label: "Hazardous", range: "301–500", min: 301, max: 500, bg: "#640015", text: "#FFFFFF", weight: "font-bold", guidance: "Health warning of emergency conditions; whole population is likely affected." },
];

export const getLocalDateString = (offsetDays = 0) => {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/**
 * Returns category metadata, colors, and accessibility text colors for a given AQI score.
 */
export const getAQICategory = (score) => {
  const val = Math.ceil(Number(score) || 0);
  const category = EPA_AQI_CATEGORIES.find(({ max }) => val <= max) || EPA_AQI_CATEGORIES.at(-1);
  return {
    label: category.label,
    color: category.bg,
    text: category.text,
    guidance: category.guidance,
  };
};

/**
 * EPA Piecewise Linear Interpolation helper:
 * Ip = [(I_Hi - I_Lo) / (BP_Hi - BP_Lo)] * (Cp - BP_Lo) + I_Lo
 */
function interpolate(c, bpLo, bpHi, iLo, iHi) {
  return Math.round(((iHi - iLo) / (bpHi - bpLo)) * (c - bpLo) + iLo);
}

/**
 * Sub-Index calculation for PM2.5 (ug/m3, 24-hr truncation)
 */
export function calculateSubIndexPM25(conc) {
  const c = Math.floor(Math.max(0, conc) * 10) / 10; // 1-decimal truncation per EPA standard
  if (c <= 12.0) return interpolate(c, 0.0, 12.0, 0, 50);
  if (c <= 35.4) return interpolate(c, 12.1, 35.4, 51, 100);
  if (c <= 55.4) return interpolate(c, 35.5, 55.4, 101, 150);
  if (c <= 150.4) return interpolate(c, 55.5, 150.4, 151, 200);
  if (c <= 250.4) return interpolate(c, 150.5, 250.4, 201, 300);
  if (c <= 500.4) return interpolate(c, 250.5, 500.4, 301, 500);
  return 500;
}

/**
 * Sub-Index calculation for PM10 (ug/m3, 24-hr truncation)
 */
export function calculateSubIndexPM10(conc) {
  const c = Math.floor(Math.max(0, conc));
  if (c <= 54) return interpolate(c, 0, 54, 0, 50);
  if (c <= 154) return interpolate(c, 55, 154, 51, 100);
  if (c <= 254) return interpolate(c, 155, 254, 101, 150);
  if (c <= 354) return interpolate(c, 255, 354, 151, 200);
  if (c <= 424) return interpolate(c, 355, 424, 201, 300);
  if (c <= 604) return interpolate(c, 425, 604, 301, 500);
  return 500;
}

/**
 * Sub-Index calculation for Ozone O3 (ppm, 8-hr truncation)
 */
export function calculateSubIndexO3(ppm) {
  const c = Math.floor(Math.max(0, ppm) * 1000) / 1000;
  if (c <= 0.054) return interpolate(c, 0.0, 0.054, 0, 50);
  if (c <= 0.070) return interpolate(c, 0.055, 0.070, 51, 100);
  if (c <= 0.085) return interpolate(c, 0.071, 0.085, 101, 150);
  if (c <= 0.105) return interpolate(c, 0.086, 0.105, 151, 200);
  if (c <= 0.200) return interpolate(c, 0.106, 0.200, 201, 300);
  return 300;
}

/**
 * Sub-Index calculation for NO2 (ppb, 1-hr truncation)
 */
export function calculateSubIndexNO2(ppb) {
  const c = Math.floor(Math.max(0, ppb));
  if (c <= 53) return interpolate(c, 0, 53, 0, 50);
  if (c <= 100) return interpolate(c, 54, 100, 51, 100);
  if (c <= 360) return interpolate(c, 101, 360, 101, 150);
  if (c <= 649) return interpolate(c, 361, 649, 151, 200);
  if (c <= 1249) return interpolate(c, 650, 1249, 201, 300);
  return 300;
}

/**
 * Sub-Index calculation for SO2 (ppb, 1-hr truncation)
 */
export function calculateSubIndexSO2(ppb) {
  const c = Math.floor(Math.max(0, ppb));
  if (c <= 35) return interpolate(c, 0, 35, 0, 50);
  if (c <= 75) return interpolate(c, 36, 75, 51, 100);
  if (c <= 185) return interpolate(c, 76, 185, 101, 150);
  if (c <= 304) return interpolate(c, 186, 304, 151, 200);
  if (c <= 604) return interpolate(c, 305, 604, 201, 300);
  return 300;
}

/**
 * Sub-Index calculation for CO (ppm, 8-hr truncation)
 */
export function calculateSubIndexCO(ppm) {
  const c = Math.floor(Math.max(0, ppm) * 10) / 10;
  if (c <= 4.4) return interpolate(c, 0.0, 4.4, 0, 50);
  if (c <= 9.4) return interpolate(c, 4.5, 9.4, 51, 100);
  if (c <= 12.4) return interpolate(c, 9.5, 12.4, 101, 150);
  if (c <= 15.4) return interpolate(c, 12.5, 15.4, 151, 200);
  if (c <= 30.4) return interpolate(c, 15.5, 30.4, 201, 300);
  return 300;
}

/**
 * Composite Official EPA AQI:
 * AQI = max(SubIndex_PM2.5, SubIndex_O3, SubIndex_NO2, SubIndex_SO2, SubIndex_CO)
 */
export function calculateCompositeEPA_AQI({ pm25 = 0, o3_ppm = 0, no2_ppb = 0, so2_ppb = 0, co_ppm = 0 }) {
  const sPM25 = calculateSubIndexPM25(pm25);
  const sO3 = calculateSubIndexO3(o3_ppm);
  const sNO2 = calculateSubIndexNO2(no2_ppb);
  const sSO2 = calculateSubIndexSO2(so2_ppb);
  const sCO = calculateSubIndexCO(co_ppm);

  const subIndices = {
    PM25: sPM25,
    O3: sO3,
    NO2: sNO2,
    SO2: sSO2,
    CO: sCO,
  };

  let maxAQI = 0;
  let governingPollutant = "PM2.5";

  for (const [p, val] of Object.entries(subIndices)) {
    if (val > maxAQI) {
      maxAQI = val;
      governingPollutant = p;
    }
  }

  return {
    aqi: maxAQI,
    governingPollutant,
    subIndices,
    category: getAQICategory(maxAQI),
  };
}
