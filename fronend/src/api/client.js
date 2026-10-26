// frontend/src/api/client.js
const API_BASE_URL = 'http://localhost:8000/api';

/**
 * Fetch historical AQI dataset records for D3.js charts
 */
export const fetchHistoricalAQI = async (state = '') => {
    try {
        const url = state ? `${API_BASE_URL}/aqi/historical?state=${encodeURIComponent(state)}` : `${API_BASE_URL}/aqi/historical`;
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Server error: ${response.statusText}`);
        }
        const result = await response.json();
        return result.data;
    } catch (error) {
        console.error('Failed to fetch historical AQI:', error);
        throw error;
    }
};

/**
 * Submit user health & exposure data to FastAPI for AI model prediction
 */
export const submitPredictionRequest = async (formData) => {
    try {
        const response = await fetch(`${API_BASE_URL}/predict`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(formData),
        });

        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.detail || 'Prediction request failed.');
        }

        return await response.json();
    } catch (error) {
        console.error('Failed to request prediction:', error);
        throw error;
    }
};