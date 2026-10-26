import os
import pandas as pd
import numpy as np
from typing import List, Dict, Any, Optional, Tuple

# Path configuration
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
AQI_CSV_PATH = os.path.join(DATA_DIR, "processed_daily_aqi_2021_2023.csv")
HEALTH_CSV_PATH = os.path.join(DATA_DIR, "processed_health_data_2021_2023.csv")

# In-memory dataframe caches
_aqi_df: Optional[pd.DataFrame] = None
_health_df: Optional[pd.DataFrame] = None


def load_datasets() -> Tuple[pd.DataFrame, pd.DataFrame]:
    """Loads CSV files into memory once at application launch."""
    global _aqi_df, _health_df

    if os.path.exists(AQI_CSV_PATH):
        _aqi_df = pd.read_csv(AQI_CSV_PATH)
        _aqi_df['DATE'] = pd.to_datetime(_aqi_df['DATE'])
        _aqi_df['YEAR'] = _aqi_df['DATE'].dt.year
        _aqi_df['MONTH'] = _aqi_df['DATE'].dt.month
        _aqi_df['MONTH_NAME'] = _aqi_df['DATE'].dt.strftime('%b')
    else:
        _aqi_df = pd.DataFrame()

    if os.path.exists(HEALTH_CSV_PATH):
        _health_df = pd.read_csv(HEALTH_CSV_PATH)
    else:
        _health_df = pd.DataFrame()

    return _aqi_df, _health_df


def get_historical_aqi(
    state: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    limit: int = 1500
) -> List[Dict[str, Any]]:
    """
    Returns time-series EPA records for D3.js timeline charts.
    """
    global _aqi_df
    if _aqi_df is None or _aqi_df.empty:
        load_datasets()

    df = _aqi_df.copy()
    if df.empty:
        return []

    if state and state.lower() != "all":
        df = df[df['STATE'].str.lower() == state.lower()]

    if start_date:
        try:
            start_dt = pd.to_datetime(start_date)
            df = df[df['DATE'] >= start_dt]
        except Exception:
            pass

    if end_date:
        try:
            end_dt = pd.to_datetime(end_date)
            df = df[df['DATE'] <= end_dt]
        except Exception:
            pass

    df = df.sort_values(by='DATE')
    if len(df) > limit:
        # Sample evenly if dataset exceeds limit for fast frontend SVG rendering
        step = max(1, len(df) // limit)
        df = df.iloc[::step]

    records = []
    for _, row in df.iterrows():
        records.append({
            "state": str(row['STATE']),
            "date": row['DATE'].strftime('%Y-%m-%d'),
            "daily_aqi": round(float(row['DAILY_AQI']), 1),
            "aqi_category": str(row['AQI_CATEGORY']),
            "pm25": round(float(row.get('PM25_CONC_UGM3', 0.0)), 2),
            "pm10": round(float(row.get('PM10_CONC_UGM3', 0.0)), 2),
            "o3": round(float(row.get('OZONE_CONC_PPM', 0.0)) * 1000, 2),  # convert to ppb scale for chart
            "no2": round(float(row.get('NO2_CONC_PPB', 0.0)), 2),
            "so2": round(float(row.get('SO2_CONC_PPB', 0.0)), 2),
            "high_aqi_alert": int(row.get('HIGH_AQI_ALERT', 0))
        })
    return records


def get_monthly_aggregates(state: Optional[str] = None, year: Optional[int] = None) -> List[Dict[str, Any]]:
    """
    Computes monthly aggregates for D3.js grouped/stacked bar charts.
    """
    global _aqi_df
    if _aqi_df is None or _aqi_df.empty:
        load_datasets()

    df = _aqi_df.copy()
    if df.empty:
        return []

    if state and state.lower() != "all":
        df = df[df['STATE'].str.lower() == state.lower()]

    if year:
        df = df[df['YEAR'] == int(year)]

    grouped = df.groupby(['MONTH', 'MONTH_NAME']).agg({
        'DAILY_AQI': ['mean', 'max'],
        'PM25_CONC_UGM3': 'mean',
        'OZONE_CONC_PPM': 'mean',
        'NO2_CONC_PPB': 'mean'
    }).reset_index()

    grouped.columns = ['month_num', 'month_name', 'avg_aqi', 'max_aqi', 'avg_pm25', 'avg_o3', 'avg_no2']
    grouped = grouped.sort_values(by='month_num')

    results = []
    for _, row in grouped.iterrows():
        results.append({
            "state": state or "Combined",
            "month_num": int(row['month_num']),
            "month_name": str(row['month_name']),
            "avg_aqi": round(float(row['avg_aqi']), 1),
            "max_aqi": round(float(row['max_aqi']), 1),
            "avg_pm25": round(float(row['avg_pm25']), 2),
            "avg_o3": round(float(row['avg_o3']) * 1000, 2),
            "avg_no2": round(float(row['avg_no2']), 2)
        })
    return results


def get_population_sample(sample_size: int = 350) -> List[Dict[str, Any]]:
    """
    Returns sampled CDC NHIS respondents for the D3 2D Multi-Modal Exposure Matrix scatter plot.
    """
    global _health_df
    if _health_df is None or _health_df.empty:
        load_datasets()

    df = _health_df.copy()
    if df.empty:
        return []

    sampled = df.sample(n=min(sample_size, len(df)), random_state=42)
    records = []

    # Deterministic mapping for scatter coordinates based on chronic flags
    for i, (_, row) in enumerate(sampled.iterrows()):
        age = int(row['AGE_YEARS'])
        asthma = int(row['HAS_ASTHMA'])
        copd = int(row['HAS_COPD'])
        hd = int(row['HAS_HEART_DISEASE'])
        smoker = int(row['IS_CURRENT_SMOKER'])

        # Baseline vulnerability estimation
        p_hat = min(0.95, max(0.05, (
            (age / 120.0) * 0.35 +
            (asthma * 0.25) +
            (copd * 0.30) +
            (hd * 0.20) +
            (smoker * 0.15)
        )))

        # Simulate ambient exposure spread across standard zones
        zone_seed = i % 4
        if zone_seed == 0:  # Green
            aqi = float(np.random.normal(48, 12))
            zone_name = "Green Zone (Low Dual-Risk)"
            zone_id = 0
        elif zone_seed == 1:  # Yellow
            aqi = float(np.random.normal(120, 20))
            zone_name = "Yellow Zone (Environmental Warning)"
            zone_id = 1
        elif zone_seed == 2:  # Orange
            aqi = float(np.random.normal(55, 14))
            p_hat = max(0.40, p_hat)
            zone_name = "Orange Zone (Personal Sensitivity)"
            zone_id = 2
        else:  # Red
            aqi = float(np.random.normal(135, 25))
            p_hat = max(0.42, p_hat)
            zone_name = "Red Zone (Severe Dual-Risk Danger)"
            zone_id = 3

        records.append({
            "id": i,
            "age": age,
            "p_hat": round(p_hat, 3),
            "simulated_aqi": max(15.0, min(300.0, round(aqi, 1))),
            "zone_id": zone_id,
            "zone_name": zone_name,
            "has_asthma": asthma,
            "has_copd": copd,
            "is_smoker": smoker
        })

    return records
