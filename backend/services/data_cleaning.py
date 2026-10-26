# Re-export data services for compatibility with both naming conventions
from .data_service import (
    load_datasets,
    get_historical_aqi,
    get_monthly_aggregates,
    get_population_sample
)

__all__ = [
    "load_datasets",
    "get_historical_aqi",
    "get_monthly_aggregates",
    "get_population_sample"
]
