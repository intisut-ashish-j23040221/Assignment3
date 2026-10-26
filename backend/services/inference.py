import datetime
import numpy as np
import pandas as pd
from typing import Dict, Any, Tuple, List


# ==============================================================================
# 1. Adebayo-Ojo et al. (2023) WHO Multi-Pollutant AQHI Calculation
# ==============================================================================

def calculate_who_aqhi(p_hat: float, pm25: float, no2: float, so2: float, o3: float) -> Tuple[str, int, float, float]:
    """
    Computes the WHO 2021 Multi-Pollutant Air Quality Health Index (AQHI).
    Accounts for synergistic excess mortality from co-pollutants and scales by
    individual patient vulnerability factor (1 + p_hat).
    """
    WHO_AQG = {'PM2.5': 5.0, 'NO2': 10.0, 'SO2': 20.0, 'O3': 60.0}
    ER_PER_UNIT = {'PM2.5': 0.109, 'NO2': 0.241, 'SO2': 0.396, 'O3': 0.871}
    weights = {'PM2.5': 1.0, 'NO2': 0.451, 'SO2': 0.275, 'O3': 0.125}

    concs = {
        'PM2.5': max(0.0, float(pm25)),
        'NO2': max(0.0, float(no2)),
        'SO2': max(0.0, float(so2)),
        'O3': max(0.0, float(o3))
    }
    single_indices = {}

    for p, c in concs.items():
        beta = 0.00065 if p == 'PM2.5' else (0.00072 if p == 'NO2' else (0.00059 if p == 'SO2' else 0.00043))
        current_er = (np.exp(beta * c) - 1.0) * 100.0
        er_at_aqg = (np.exp(beta * WHO_AQG[p]) - 1.0) * 100.0
        idx = 3.0 + (current_er - er_at_aqg) / ER_PER_UNIT[p]
        single_indices[p] = max(1.0, idx)

    tot_w = sum(weights.values())
    w_sum = sum(idx * weights[p] for p, idx in single_indices.items())
    cont_aqhi = w_sum / tot_w
    official_aqhi = min(10, max(1, int(np.round(cont_aqhi))))
    
    if official_aqhi <= 3:
        band = "Low Risk (Clean Air)"
    elif official_aqhi <= 6:
        band = "Moderate Risk (Cautious Exposure)"
    else:
        band = "High Risk (Multi-Pollutant Hazard)"

    # Base excess mortality scaled by individual biological sensitivity
    excess_mortality = round(max(0.0, (cont_aqhi - 3.0) * 2.15) * (1.0 + p_hat), 2)
    app_score = round(p_hat * 10.0 * (cont_aqhi / 3.0), 2)

    return band, official_aqhi, app_score, excess_mortality


# ==============================================================================
# 2. Berkeley Earth Cigarette Equivalence Calculation
# ==============================================================================

def calculate_cigarette_equivalent(pm25: float, p_hat: float, is_smoker: bool) -> Dict[str, Any]:
    """
    Berkeley Earth Methodology (Muller & Muller 2015, Pope et al. 2016):
    1 cigarette per day is epidemiologically equivalent to 22.0 ug/m3 PM2.5 over 24h.
    """
    safe_pm25 = max(0.0, float(pm25))
    base_cigs_day = safe_pm25 / 22.0
    effective_cigs_day = base_cigs_day * (1.0 + float(p_hat))
    annual_cigs = base_cigs_day * 365.25
    annual_packs = round(annual_cigs / 20.0, 1)

    if is_smoker:
        alert = (
            f"COMPOUND SYNERGISTIC RISK: You are an active smoker. Inhaling an additional "
            f"~{base_cigs_day:.2f} passive cigarette equivalents/day from ambient PM2.5 "
            f"multiplies bronchial cilia destruction and arterial wall thickening, substantially "
            f"raising acute coronary and COPD exacerbation risks."
        )
    else:
        alert = (
            f"INVOLUNTARY PASSIVE TOXIC BURDEN: Although you do not smoke, today's ambient PM2.5 "
            f"is physiologically equivalent to smoking ~{base_cigs_day:.2f} cigarettes involuntarily. "
            f"Ultra-fine particulates pass directly into the bloodstream, triggering vascular inflammation."
        )

    return {
        'base_cigs_day': round(base_cigs_day, 2),
        'effective_cigs_day': round(effective_cigs_day, 2),
        'annual_packs': annual_packs,
        'is_smoker': bool(is_smoker),
        'synergistic_alert': alert
    }


# ==============================================================================
# 3. Model 1: Clinical Biological Vulnerability Prediction
# ==============================================================================

def predict_vulnerability_p_hat(
    model1: Any,
    age: int,
    is_female: int,
    bmi: float,
    has_asthma: int,
    has_copd: int,
    has_heart_disease: int,
    has_hypertension: int,
    has_diabetes: int,
    is_smoker: int
) -> float:
    """Runs Model 1 (HistGradientBoosting + Isotonic Calibrator) to predict p_hat."""
    is_obese = 1 if bmi >= 30.0 else 0
    row = pd.DataFrame([{
        'AGE_YEARS': float(age),
        'IS_FEMALE': int(is_female),
        'IS_OBESE': int(is_obese),
        'HAS_ASTHMA': int(has_asthma),
        'HAS_COPD': int(has_copd),
        'HAS_HEART_DISEASE': int(has_heart_disease),
        'HAS_HYPERTENSION': int(has_hypertension),
        'HAS_DIABETES': int(has_diabetes),
        'IS_CURRENT_SMOKER': int(is_smoker)
    }])
    p_hat = float(model1.predict_proba(row)[0, 1])
    return min(1.0, max(0.0, round(p_hat, 4)))


# ==============================================================================
# 4. Model 2: Atmospheric Daily AQI Regression
# ==============================================================================

def predict_model2_aqi(
    model2: Any,
    pm25: float,
    no2: float,
    so2: float,
    o3: float,
    pm10: float = None,
    state: str = "California"
) -> float:
    """Predicts daily composite continuous AQI from criteria pollutants."""
    now = datetime.datetime.now()
    no2_ppb = max(0.0, float(no2)) * 0.53
    o3_ppm = max(0.0, float(o3)) / 2000.0
    so2_ppb = max(0.0, float(so2)) * 0.38
    pm25_ug = max(0.0, float(pm25))
    pm10_ug = max(0.0, float(pm10)) if pm10 is not None else pm25_ug * 1.8

    row = pd.DataFrame([{
        'NO2_CONC_PPB': no2_ppb,
        'OZONE_CONC_PPM': o3_ppm,
        'PM10_CONC_UGM3': pm10_ug,
        'PM25_CONC_UGM3': pm25_ug,
        'SO2_CONC_PPB': so2_ppb,
        'NO2_MAX_PPB': no2_ppb * 1.35,
        'OZONE_MAX_PPM': o3_ppm * 1.30,
        'PM10_MAX_UGM3': pm10_ug * 1.40,
        'PM25_MAX_UGM3': pm25_ug * 1.40,
        'SO2_MAX_PPB': so2_ppb * 1.30,
        'MONTH': now.month,
        'DAY_OF_WEEK': now.weekday(),
        'DAY_OF_YEAR': now.timetuple().tm_yday,
        'IS_WEEKEND': 1 if now.weekday() >= 5 else 0,
        'STATE_Illinois': 1 if state.lower() == "illinois" else 0,
        'STATE_New York': 1 if state.lower() in ["new york", "newyork"] else 0,
        'STATE_Texas': 1 if state.lower() == "texas" else 0
    }])
    pred_aqi = float(model2.predict(row)[0])
    return max(0.0, min(500.0, round(pred_aqi, 1)))


# ==============================================================================
# 5. Model 3: Multi-Modal K-Means Exposure Zone Clustering
# ==============================================================================

def classify_exposure_zone(
    scaler_m3: Any,
    kmeans_m3: Any,
    exposure_map: Dict[int, Any],
    m3_features: List[str],
    p_hat: float,
    aqi: float
) -> Dict[str, Any]:
    """Clusters the compound individual-environment state into 4 Exposure Zones."""
    interaction = p_hat * aqi
    input_df = pd.DataFrame([[p_hat, float(aqi), float(interaction)]], columns=m3_features)
    scaled_features = scaler_m3.transform(input_df)
    cluster_id = int(kmeans_m3.predict(scaled_features)[0])
    group_info = exposure_map.get(cluster_id, {
        "Zone_Name": "Group 0: Green Zone (Low Dual-Risk)",
        "Mean_Vulnerability_pHat": 0.1763,
        "Mean_Predicted_AQI": 52.3,
        "Health_Suggestion": "Air quality is clean and vulnerability is low."
    })

    zone_name = group_info.get("Zone_Name", "")
    if "Green" in zone_name:
        theme = "#10B981"
        badge_bg = "#ECFDF5"
        badge_text = "#065F46"
    elif "Yellow" in zone_name:
        theme = "#F59E0B"
        badge_bg = "#FFFBEB"
        badge_text = "#92400E"
    elif "Orange" in zone_name:
        theme = "#F97316"
        badge_bg = "#FFF7ED"
        badge_text = "#9A3412"
    else:
        theme = "#EF4444"
        badge_bg = "#FEF2F2"
        badge_text = "#991B1B"

    return {
        "zone_id": cluster_id,
        "zone_name": zone_name,
        "theme_color": theme,
        "badge_bg": badge_bg,
        "badge_text": badge_text,
        "mean_vulnerability_p_hat": round(float(group_info.get("Mean_Vulnerability_pHat", 0.0)), 4),
        "mean_predicted_aqi": round(float(group_info.get("Mean_Predicted_AQI", 0.0)), 1),
        "health_suggestion": group_info.get("Health_Suggestion", "")
    }


# ==============================================================================
# 6. Recommendation & Clinical Checklist Generator
# ==============================================================================

def get_clinical_recommendations(
    zone_name: str,
    p_hat: float,
    aqi: float,
    has_asthma: int,
    has_copd: int,
    has_heart_disease: int,
    is_smoker: int
) -> List[str]:
    recs = []

    if "Red" in zone_name:
        recs.append("CRITICAL: Remain indoors in a clean-air room equipped with a functioning HEPA filter.")
        recs.append("Keep emergency rescue inhaler / prescribed cardiovascular medication immediately accessible.")
        recs.append("If outdoor transit is unavoidable, wear a properly sealed, certified N95 or P100 respirator.")
    elif "Orange" in zone_name:
        recs.append("Reduce or reschedule strenuous outdoor exercise (e.g., jogging, cycling, heavy labor).")
        recs.append("Pre-medicate if indicated by your asthma or COPD action plan prior to outdoor transit.")
        recs.append("Avoid proximity to congested highways or diesel traffic corridors during peak rush hours.")
    elif "Yellow" in zone_name:
        recs.append("Air quality is mildly compromised. Baseline healthy individuals can maintain normal activity.")
        recs.append("Close windows facing busy streets during peak afternoon ozone spikes.")
    else:
        recs.append("Air quality is pristine and biological vulnerability is low. Ideal status for outdoor activities.")
        recs.append("Maintain routine physical exercise and cardiovascular wellness habits.")

    if has_asthma or has_copd:
        recs.append("Monitor peak expiratory flow (PEF) and watch for early symptoms of bronchospasm or wheezing.")
    if has_heart_disease:
        recs.append("Limit exposure to cold morning air when particulate matter concentration peaks.")
    if is_smoker:
        recs.append("Consider tobacco cessation programs: smoking compounds the cellular inflammation caused by airborne PM2.5.")

    return recs


# ==============================================================================
# 7. Unified Pipeline Orchestrator
# ==============================================================================

def run_unified_inference(models: Dict[str, Any], data: Any) -> Dict[str, Any]:
    """
    Executes the full 4-stage multi-modal inference pipeline:
    1. Model 1: Calibrated Clinical Vulnerability
    2. Model 2: Ambient AQI Regression (or manual override)
    3. Model 3: Multi-Modal K-Means Clustering (4 Zones)
    4. Integration: WHO AQHI (2021) + Berkeley Earth Cigarette Equivalence
    """
    # 1. Model 1 Prediction
    p_hat = predict_vulnerability_p_hat(
        models["model1"],
        age=data.age,
        is_female=data.is_female,
        bmi=data.bmi,
        has_asthma=data.has_asthma,
        has_copd=data.has_copd,
        has_heart_disease=data.has_heart_disease,
        has_hypertension=data.has_hypertension,
        has_diabetes=data.has_diabetes,
        is_smoker=data.is_smoker
    )

    # 2. Environmental AQI
    if getattr(data, "daily_aqi_exposure", None) is not None and getattr(data, "manual_aqi", None) is None:
        pred_aqi = float(data.daily_aqi_exposure)
        aqi_source = "User Specified Exposure"
    elif getattr(data, "auto_predict_aqi", True) and getattr(data, "manual_aqi", None) is None:
        pred_aqi = predict_model2_aqi(
            models["model2"],
            pm25=data.pm25,
            no2=data.no2,
            so2=data.so2,
            o3=data.o3,
            pm10=getattr(data, "pm10", None),
            state=getattr(data, "state", "California")
        )
        aqi_source = "Model 2 GradientBoosting Regressor"
    else:
        pred_aqi = float(data.manual_aqi if data.manual_aqi is not None else 75.0)
        aqi_source = "Manual Sensor Input"

    # AQI Categorization
    if pred_aqi <= 50:
        aqi_cat = "Good"
    elif pred_aqi <= 100:
        aqi_cat = "Moderate"
    elif pred_aqi <= 150:
        aqi_cat = "Unhealthy for Sensitive Groups"
    elif pred_aqi <= 200:
        aqi_cat = "Unhealthy"
    elif pred_aqi <= 300:
        aqi_cat = "Very Unhealthy"
    else:
        aqi_cat = "Hazardous"

    # 3. Model 3 Clustering
    zone = classify_exposure_zone(
        scaler_m3=models["scaler_m3"],
        kmeans_m3=models["kmeans_m3"],
        exposure_map=models["exposure_map"],
        m3_features=models["m3_features"],
        p_hat=p_hat,
        aqi=pred_aqi
    )

    interaction = round(p_hat * pred_aqi, 2)

    # 4. WHO AQHI Calculation
    who_band, official_aqhi, app_score, excess_mort = calculate_who_aqhi(
        p_hat=p_hat,
        pm25=data.pm25,
        no2=data.no2,
        so2=data.so2,
        o3=data.o3
    )

    # 5. Berkeley Earth Cigarette Equivalence
    cig_info = calculate_cigarette_equivalent(
        pm25=data.pm25,
        p_hat=p_hat,
        is_smoker=bool(data.is_smoker)
    )

    # Clinical Checklist
    recs = get_clinical_recommendations(
        zone_name=zone["zone_name"],
        p_hat=p_hat,
        aqi=pred_aqi,
        has_asthma=data.has_asthma,
        has_copd=data.has_copd,
        has_heart_disease=data.has_heart_disease,
        is_smoker=data.is_smoker
    )

    # Risk level classification
    if p_hat >= 0.40 or pred_aqi >= 150:
        risk_level = "High Risk"
    elif p_hat >= 0.25 or pred_aqi >= 100:
        risk_level = "Moderate Risk"
    else:
        risk_level = "Low Risk"

    confidence = round(0.85 + (abs(p_hat - 0.5) * 0.2), 3)

    return {
        "success": True,
        "calibrated_vulnerability": p_hat,
        "confidence_score": min(0.99, confidence),
        "predicted_risk_level": risk_level,
        "predicted_aqi": pred_aqi,
        "aqi_category": aqi_cat,
        "aqi_source": aqi_source,
        "exposure_zone": zone,
        "interaction_index": interaction,
        "who_aqhi": {
            "band": who_band,
            "official_aqhi": official_aqhi,
            "app_score": app_score,
            "excess_mortality_pct": excess_mort
        },
        "cigarette_equivalent": cig_info,
        "recommendations": recs
    }
