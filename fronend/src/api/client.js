// frontend/src/api/client.js
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api';

/**
 * Helper to handle HTTP errors consistently
 */
async function handleResponse(response) {
    if (!response.ok) {
        let errorMessage = `Server error: ${response.status} ${response.statusText}`;
        try {
            const errorJson = await response.json();
            if (errorJson.detail) {
                if (Array.isArray(errorJson.detail)) {
                    errorMessage = errorJson.detail.map(d => `${d.loc ? d.loc.join('.') : ''}: ${d.msg}`).join(', ');
                } else {
                    errorMessage = errorJson.detail;
                }
            }
        } catch {
            // response was not JSON
        }
        throw new Error(errorMessage);
    }
    return await response.json();
}

/**
 * 1. Fetch historical EPA daily observations for D3.js timeline charts (GET)
 */
export const fetchHistoricalAQI = async (state = '', startDate = '', endDate = '', limit = 1000) => {
    const params = new URLSearchParams();
    const requestedState = state === 'All 4 Benchmark States (Combined)' ? 'All' : state;
    if (requestedState && requestedState !== 'All') params.append('state', requestedState);
    if (startDate) params.append('start_date', startDate);
    if (endDate) params.append('end_date', endDate);
    if (limit) params.append('limit', limit.toString());

    const url = `${API_BASE_URL}/aqi/historical?${params.toString()}`;
    const response = await fetch(url);
    const result = await handleResponse(response);
    return result.data || [];
};

/**
 * 2. Fetch monthly aggregated pollutant summary for D3.js grouped bar charts (GET)
 */
export const fetchMonthlySummary = async (state = 'California', year = null) => {
    const params = new URLSearchParams();
    if (state) params.append('state', state);
    if (year) params.append('year', year.toString());

    const url = `${API_BASE_URL}/aqi/summary?${params.toString()}`;
    const response = await fetch(url);
    const result = await handleResponse(response);
    return result.data || [];
};

/**
 * 3. Fetch CDC NHIS population benchmark respondents for D3.js scatter plot (GET)
 */
export const fetchPopulationDistribution = async (sampleSize = 350) => {
    const url = `${API_BASE_URL}/health/distribution?sample_size=${sampleSize}`;
    const response = await fetch(url);
    const result = await handleResponse(response);
    return result.data || [];
};

/**
 * 4. Submit user health & exposure data to FastAPI for AI model prediction (POST)
 */
export const submitPredictionRequest = async (formData) => {
    const response = await fetch(`${API_BASE_URL}/predict`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
    });
    return await handleResponse(response);
};

/**
 * 5. Retrieve stored user profile by ID (GET)
 */
export const getUserProfile = async (profileId = 'default') => {
    const response = await fetch(`${API_BASE_URL}/profile/${encodeURIComponent(profileId)}`);
    return await handleResponse(response);
};

/**
 * 6. Save or update user profile idempotently on server (PUT)
 */
export const saveUserProfile = async (profileId, profileData) => {
    const response = await fetch(`${API_BASE_URL}/profile/${encodeURIComponent(profileId)}`, {
        method: 'PUT',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(profileData),
    });
    return await handleResponse(response);
};

/**
 * 7. Delete / reset user profile on server (DELETE)
 */
export const deleteUserProfile = async (profileId) => {
    const response = await fetch(`${API_BASE_URL}/profile/${encodeURIComponent(profileId)}`, {
        method: 'DELETE',
    });
    return await handleResponse(response);
};

/**
 * 8. Check FastAPI server status & loaded models (GET)
 */
export const checkSystemHealth = async () => {
    try {
        const response = await fetch(`${API_BASE_URL}/health`);
        return await handleResponse(response);
    } catch (error) {
        console.error('Unable to check FastAPI system health:', error);
        return { status: 'offline', models_loaded: {} };
    }
};