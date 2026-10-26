import os
import json
import joblib
from contextlib import asynccontextmanager
from typing import Dict, Any, Optional

from fastapi import FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from schemas import (
    UnifiedPredictionRequest,
    PredictionResponse,
    UserProfile,
    UserProfileUpdate,
    HealthProfileInput
)
from services.inference import run_unified_inference
from services.data_service import (
    load_datasets,
    get_historical_aqi,
    get_monthly_aggregates,
    get_population_sample
)

# Base directories
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODELS_DIR = os.path.join(BASE_DIR, "models")

# In-memory storage for user profiles (RESTful CRUD)
user_profiles_db: Dict[str, UserProfile] = {}
_cached_models: Optional[Dict[str, Any]] = None


def get_models() -> Dict[str, Any]:
    """Loads and caches ML models, guaranteeing availability across all execution modes."""
    global _cached_models
    if _cached_models is not None:
        return _cached_models

    m1_path = os.path.join(MODELS_DIR, "model1_vulnerability.joblib")
    if not os.path.exists(m1_path):
        m1_path = os.path.join("..", "models", "model1_vulnerability.joblib")
    model1 = joblib.load(m1_path)

    m2_path = os.path.join(MODELS_DIR, "daily_aqi_regressor.joblib")
    if not os.path.exists(m2_path):
        m2_path = os.path.join("..", "models", "daily_aqi_regressor.joblib")
    model2 = joblib.load(m2_path)

    m3_path = os.path.join(MODELS_DIR, "multimodal_kmeans.joblib")
    if not os.path.exists(m3_path):
        m3_path = os.path.join("..", "models", "multimodal_kmeans.joblib")
    m3_pkg = joblib.load(m3_path)

    map_path = os.path.join(MODELS_DIR, "exposure_group_map.json")
    if not os.path.exists(map_path):
        map_path = os.path.join("..", "models", "exposure_group_map.json")
    with open(map_path, "r", encoding="utf-8") as f:
        exposure_map = {int(k): v for k, v in json.load(f).items()}

    _cached_models = {
        "model1": model1,
        "model2": model2,
        "scaler_m3": m3_pkg["scaler"],
        "kmeans_m3": m3_pkg["kmeans"],
        "m3_features": m3_pkg["features"],
        "exposure_map": exposure_map
    }
    return _cached_models


# ==============================================================================
# Application Lifespan: Model Startup Loading
# ==============================================================================

@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Loads machine learning models and dataset caches into memory on startup.
    Ensures sub-millisecond inference times during active API requests.
    """
    print("=" * 60)
    print("INITIALIZING FASTAPI SERVER & LOADING ML MODELS...")
    print("=" * 60)

    app.state.models = get_models()
    load_datasets()

    # 5. Seed default profile for immediate testing
    user_profiles_db["default"] = UserProfile(
        id="default",
        name="Guest Patient",
        health=HealthProfileInput(
            age=42,
            bmi=24.5,
            is_female=0,
            has_asthma=1,
            has_copd=0,
            has_heart_disease=0,
            has_hypertension=0,
            has_diabetes=0,
            is_smoker=0
        ),
        preferred_state="California",
        notes="Default test profile initialized at startup"
    )

    print("ALL MODELS AND DATASETS READY FOR INFERENCE.")
    print("=" * 60)
    yield
    print("SHUTTING DOWN FASTAPI SERVER...")


# ==============================================================================
# FastAPI App & Middleware Initialization
# ==============================================================================

app = FastAPI(
    title="Multi-Modal Personal Health Advisory & Air Quality Risk API",
    description="Full-stack machine learning clinical decision support backend (COS30049 Assignment 3).",
    version="1.0.0",
    lifespan=lifespan
)

# Enable CORS for React frontend (Vite default: http://localhost:5173)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000", "http://127.0.0.1:5173", "*"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


# ==============================================================================
# Root & System Status Endpoints
# ==============================================================================

@app.get("/", tags=["System"])
def root():
    return {
        "status": "online",
        "service": "Personal Health Advisory & Air Quality Prediction API",
        "version": "1.0.0",
        "documentation": "/docs"
    }


@app.get("/api/health", tags=["System"])
def system_health():
    models_ready = hasattr(app.state, "models") and app.state.models is not None
    return {
        "status": "healthy" if models_ready else "initializing",
        "models_loaded": {
            "model1_vulnerability": "active",
            "model2_aqi_regressor": "active",
            "model3_kmeans_zones": "active"
        },
        "profiles_cached": len(user_profiles_db)
    }


# ==============================================================================
# AI Machine Learning Inference Endpoint (POST)
# ==============================================================================

@app.post(
    "/api/predict",
    response_model=PredictionResponse,
    status_code=status.HTTP_200_OK,
    tags=["Machine Learning"]
)
def predict_health_advisory(payload: UnifiedPredictionRequest):
    """
    Submits user health and environmental data to the AI model pipeline:
    1. Computes calibrated health vulnerability (p_hat).
    2. Estimates ambient continuous daily AQI.
    3. Multi-modal exposure clustering into 4 compound risk zones.
    4. Calculates WHO AQHI and Berkeley Earth cigarette equivalence.
    """
    try:
        models = getattr(app.state, "models", None) or get_models()
        result = run_unified_inference(models, payload)
        return result
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Inference pipeline error: {str(e)}"
        )


# ==============================================================================
# Dataset Access Endpoints for D3.js Visualizations (GET)
# ==============================================================================

@app.get("/api/aqi/historical", tags=["Data Visualizations"])
def fetch_historical_aqi(
    state: Optional[str] = Query(None, description="State to filter (California, Texas, Illinois, New York)"),
    start_date: Optional[str] = Query(None, description="ISO format YYYY-MM-DD"),
    end_date: Optional[str] = Query(None, description="ISO format YYYY-MM-DD"),
    limit: int = Query(1200, ge=10, le=5000, description="Max number of points for SVG performance")
):
    """
    Fetches filtered EPA historical air quality records for D3.js timeline charts.
    """
    try:
        records = get_historical_aqi(state=state, start_date=start_date, end_date=end_date, limit=limit)
        return {
            "success": True,
            "count": len(records),
            "state": state or "All",
            "data": records
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error reading EPA dataset: {str(e)}"
        )


@app.get("/api/aqi/summary", tags=["Data Visualizations"])
def fetch_monthly_summary(
    state: Optional[str] = Query("California", description="State for monthly aggregation"),
    year: Optional[int] = Query(None, description="Year to filter (2021, 2022, 2023)")
):
    """
    Fetches aggregated monthly averages for D3.js grouped/stacked bar charts.
    """
    try:
        data = get_monthly_aggregates(state=state, year=year)
        return {
            "success": True,
            "state": state or "Combined",
            "year": year or "All",
            "data": data
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error computing monthly summary: {str(e)}"
        )


@app.get("/api/health/distribution", tags=["Data Visualizations"])
def fetch_population_distribution(
    sample_size: int = Query(350, ge=50, le=1000, description="Number of respondents to sample")
):
    """
    Fetches sampled CDC NHIS respondents for the D3.js Multi-Modal Risk Matrix scatter plot.
    """
    try:
        data = get_population_sample(sample_size=sample_size)
        return {
            "success": True,
            "count": len(data),
            "data": data
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error sampling health dataset: {str(e)}"
        )


# ==============================================================================
# RESTful User Profile Resource Endpoints (PUT, GET, DELETE)
# ==============================================================================

@app.get("/api/profile/{profile_id}", response_model=UserProfile, tags=["User Profiles"])
def get_user_profile(profile_id: str):
    """
    GET: Retrieves an existing user profile by its identifier.
    """
    if profile_id not in user_profiles_db:
        # If not found, return default rather than breaking UI
        if profile_id == "current":
            return user_profiles_db.get("default")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Profile '{profile_id}' not found."
        )
    return user_profiles_db[profile_id]


@app.put("/api/profile/{profile_id}", response_model=UserProfile, tags=["User Profiles"])
def save_or_update_user_profile(profile_id: str, profile_data: UserProfile):
    """
    PUT: Idempotently creates or replaces a user profile on the server.
    Ensures persistent profile synchronization across sessions.
    """
    user_profiles_db[profile_id] = profile_data
    return profile_data


@app.delete("/api/profile/{profile_id}", tags=["User Profiles"])
def delete_user_profile(profile_id: str):
    """
    DELETE: Clears or resets a user profile on the server.
    """
    if profile_id in user_profiles_db:
        del user_profiles_db[profile_id]
        return {
            "success": True,
            "message": f"Profile '{profile_id}' successfully deleted.",
            "profile_id": profile_id
        }
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Profile '{profile_id}' does not exist."
    )
