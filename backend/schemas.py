from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field, field_validator


# ==============================================================================
# 1. Health Profile Schemas (CDC NHIS Microdata Schema)
# ==============================================================================

class HealthProfileInput(BaseModel):
    age: int = Field(42, description="Age in years (18 to 85)", ge=18, le=85)
    bmi: float = Field(24.5, description="Body Mass Index (10.0 to 70.0)", ge=10.0, le=70.0)
    is_female: int = Field(0, description="Sex: 1 for Female, 0 for Male", ge=0, le=1)
    has_asthma: int = Field(0, description="1 if diagnosed with asthma, else 0", ge=0, le=1)
    has_copd: int = Field(0, description="1 if diagnosed with COPD/Emphysema, else 0", ge=0, le=1)
    has_heart_disease: int = Field(0, description="1 if diagnosed with coronary heart disease or MI, else 0", ge=0, le=1)
    has_hypertension: int = Field(0, description="1 if diagnosed with hypertension, else 0", ge=0, le=1)
    has_diabetes: int = Field(0, description="1 if diagnosed with diabetes, else 0", ge=0, le=1)
    is_smoker: int = Field(0, description="1 if current active tobacco smoker, else 0", ge=0, le=1)

    @field_validator('age')
    @classmethod
    def validate_age_range(cls, v: int) -> int:
        if v < 18 or v > 85:
            raise ValueError("Age must be between 18 and 85 years (CDC NHIS study cohort bounds).")
        return v

    @field_validator('bmi')
    @classmethod
    def validate_bmi_range(cls, v: float) -> float:
        if v < 10.0 or v > 70.0:
            raise ValueError("BMI must be between 10.0 and 70.0.")
        return round(float(v), 2)


# ==============================================================================
# 2. Environmental Pollution Inputs (EPA Ambient Standards)
# ==============================================================================

class EnvironmentalInput(BaseModel):
    pm25: float = Field(15.0, description="PM2.5 concentration in ug/m3", ge=0.0, le=500.0)
    no2: float = Field(12.0, description="NO2 concentration in ppb or ug/m3", ge=0.0, le=500.0)
    so2: float = Field(2.5, description="SO2 concentration in ppb or ug/m3", ge=0.0, le=500.0)
    o3: float = Field(35.0, description="Ground-level Ozone concentration in ppb or ug/m3", ge=0.0, le=500.0)
    pm10: Optional[float] = Field(None, description="PM10 coarse particulate concentration in ug/m3", ge=0.0, le=600.0)
    state: str = Field("California", description="Target benchmark state (California, Texas, Illinois, New York)")
    manual_aqi: Optional[float] = Field(None, description="Manual AQI override if not auto-predicting via Model 2", ge=0.0, le=500.0)
    auto_predict_aqi: bool = Field(True, description="Whether to compute AQI dynamically via Model 2 Regressor")


# ==============================================================================
# 3. Unified Inference Request
# ==============================================================================

class UnifiedPredictionRequest(BaseModel):
    """
    Unified schema accommodating both nested and flat form payloads
    from frontend components.
    """
    age: int = Field(42, ge=18, le=85)
    bmi: float = Field(24.5, ge=10.0, le=70.0)
    is_female: int = Field(0, ge=0, le=1)
    has_asthma: int = Field(0, ge=0, le=1)
    has_copd: int = Field(0, ge=0, le=1)
    has_heart_disease: int = Field(0, ge=0, le=1)
    has_hypertension: int = Field(0, ge=0, le=1)
    has_diabetes: int = Field(0, ge=0, le=1)
    is_smoker: int = Field(0, ge=0, le=1)

    # Ambient pollutant inputs (optional defaults provided)
    pm25: float = Field(15.0, ge=0.0)
    no2: float = Field(12.0, ge=0.0)
    so2: float = Field(2.5, ge=0.0)
    o3: float = Field(35.0, ge=0.0)
    pm10: Optional[float] = Field(None)
    state: str = Field("California")
    manual_aqi: Optional[float] = Field(None)
    auto_predict_aqi: bool = Field(True)
    daily_aqi_exposure: Optional[float] = Field(None, description="Optional direct AQI exposure passed by simple form")


# ==============================================================================
# 4. Multi-Modal Inference Response Schemas
# ==============================================================================

class ExposureZoneDetail(BaseModel):
    zone_id: int
    zone_name: str
    theme_color: str
    badge_bg: str
    badge_text: str
    mean_vulnerability_p_hat: float
    mean_predicted_aqi: float
    health_suggestion: str


class WhoAqhiDetail(BaseModel):
    band: str
    official_aqhi: int
    app_score: float
    excess_mortality_pct: float


class CigaretteEquivalentDetail(BaseModel):
    base_cigs_day: float
    effective_cigs_day: float
    annual_packs: float
    is_smoker: bool
    synergistic_alert: str


class PredictionResponse(BaseModel):
    success: bool = True
    calibrated_vulnerability: float = Field(..., description="Calibrated vulnerability probability p_hat (0.0 to 1.0)")
    confidence_score: float = Field(..., description="Statistical confidence score (0.0 to 1.0)")
    predicted_risk_level: str = Field(..., description="Low, Moderate, High, or Critical Risk")
    predicted_aqi: float = Field(..., description="Composite Daily AQI predicted by Model 2")
    aqi_category: str = Field(..., description="Good, Moderate, Unhealthy for Sensitive Groups, Unhealthy, etc.")
    aqi_source: str
    exposure_zone: ExposureZoneDetail
    interaction_index: float = Field(..., description="p_hat * AQI compound multiplicative risk")
    who_aqhi: WhoAqhiDetail
    cigarette_equivalent: CigaretteEquivalentDetail
    recommendations: List[str]


# ==============================================================================
# 5. RESTful User Profile Resource Schemas (PUT / GET / DELETE)
# ==============================================================================

class UserProfile(BaseModel):
    id: str = Field(..., description="Unique profile identifier (e.g. 'default' or UUID)")
    name: str = Field("Standard User", description="Display name")
    health: HealthProfileInput
    preferred_state: str = Field("California")
    notes: Optional[str] = Field(None)
    last_updated: Optional[str] = Field(None)


class UserProfileUpdate(BaseModel):
    name: Optional[str] = None
    health: Optional[HealthProfileInput] = None
    preferred_state: Optional[str] = None
    notes: Optional[str] = None


# ==============================================================================
# 6. Historical & Population Data Schemas for D3.js Charts
# ==============================================================================

class HistoricalRecord(BaseModel):
    state: str
    date: str
    daily_aqi: float
    aqi_category: str
    pm25: float
    pm10: float
    o3: float
    no2: float
    so2: float
    high_aqi_alert: int


class MonthlyAggregate(BaseModel):
    state: str
    month_name: str
    month_num: int
    avg_aqi: float
    avg_pm25: float
    avg_o3: float
    avg_no2: float
    max_aqi: float


class PopulationScatterPoint(BaseModel):
    id: int
    age: int
    p_hat: float
    simulated_aqi: float
    zone_id: int
    zone_name: str
    has_asthma: int
    is_smoker: int
