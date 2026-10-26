// frontend/src/components/InputForm.jsx
import React, { useState } from 'react';
import { submitPredictionRequest } from '../api/client';

export default function InputForm({ onPredictionSuccess }) {
    const [formData, setFormData] = useState({
        age: 45,
        bmi: 24.5,
        has_asthma: 0,
        has_copd: 0,
        has_hypertension: 0,
        is_smoker: 0,
        daily_aqi_exposure: 75.0,
    });

    const [errors, setErrors] = useState({});
    const [loading, setLoading] = useState(false);
    const [serverError, setServerError] = useState('');
    const [result, setResult] = useState(null);

    // Client-side validation logic
    const validate = () => {
        const newErrors = {};
        if (formData.age < 18 || formData.age > 85) {
            newErrors.age = 'Age must be between 18 and 85 years.';
        }
        if (formData.bmi < 10.0 || formData.bmi > 70.0) {
            newErrors.bmi = 'BMI must be between 10.0 and 70.0.';
        }
        if (formData.daily_aqi_exposure < 0 || formData.daily_aqi_exposure > 500) {
            newErrors.daily_aqi_exposure = 'AQI must be between 0 and 500.';
        }
        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setFormData((prev) => ({
            ...prev,
            [name]: type === 'checkbox' ? (checked ? 1 : 0) : parseFloat(value) || value,
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setServerError('');
        if (!validate()) return;

        setLoading(true);
        try {
            const response = await submitPredictionRequest(formData);
            setResult(response);
            if (onPredictionSuccess) {
                onPredictionSuccess(response);
            }
        } catch (err) {
            setServerError(err.message || 'Error connecting to prediction server.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div style={{ padding: '20px', border: '1px solid #ccc', borderRadius: '8px', maxWidth: '500px' }}>
            <h2>Personal Health Risk Assessment</h2>
            {serverError && <div style={{ color: 'red', marginBottom: '10px' }}>{serverError}</div>}

            <form onSubmit={handleSubmit}>
                <div style={{ marginBottom: '12px' }}>
                    <label>Age (18-85):</label>
                    <input
                        type="number"
                        name="age"
                        value={formData.age}
                        onChange={handleChange}
                        style={{ width: '100%', padding: '8px', marginTop: '4px' }}
                    />
                    {errors.age && <span style={{ color: 'red', fontSize: '12px' }}>{errors.age}</span>}
                </div>

                <div style={{ marginBottom: '12px' }}>
                    <label>BMI (10.0 - 70.0):</label>
                    <input
                        type="number"
                        step="0.1"
                        name="bmi"
                        value={formData.bmi}
                        onChange={handleChange}
                        style={{ width: '100%', padding: '8px', marginTop: '4px' }}
                    />
                    {errors.bmi && <span style={{ color: 'red', fontSize: '12px' }}>{errors.bmi}</span>}
                </div>

                <div style={{ marginBottom: '12px' }}>
                    <label>Estimated Daily AQI Exposure (0 - 500):</label>
                    <input
                        type="number"
                        step="1"
                        name="daily_aqi_exposure"
                        value={formData.daily_aqi_exposure}
                        onChange={handleChange}
                        style={{ width: '100%', padding: '8px', marginTop: '4px' }}
                    />
                    {errors.daily_aqi_exposure && <span style={{ color: 'red', fontSize: '12px' }}>{errors.daily_aqi_exposure}</span>}
                </div>

                <div style={{ marginBottom: '12px' }}>
                    <label>Health Conditions:</label>
                    <div>
                        <input type="checkbox" name="has_asthma" checked={formData.has_asthma === 1} onChange={handleChange} /> Active Asthma
                    </div>
                    <div>
                        <input type="checkbox" name="has_copd" checked={formData.has_copd === 1} onChange={handleChange} /> COPD
                    </div>
                    <div>
                        <input type="checkbox" name="has_hypertension" checked={formData.has_hypertension === 1} onChange={handleChange} /> Hypertension
                    </div>
                    <div>
                        <input type="checkbox" name="is_smoker" checked={formData.is_smoker === 1} onChange={handleChange} /> Current Smoker
                    </div>
                </div>

                <button type="submit" disabled={loading} style={{ padding: '10px 20px', cursor: 'pointer' }}>
                    {loading ? 'Evaluating...' : 'Predict Health Risk'}
                </button>
            </form>

            {result && (
                <div style={{ marginTop: '20px', padding: '15px', background: result.predicted_risk === 1 ? '#ffebee' : '#e8f5e9', borderRadius: '6px' }}>
                    <h3>Prediction Result: {result.risk_category}</h3>
                    <p><strong>Confidence Score:</strong> {(result.confidence_score * 100).toFixed(1)}%</p>
                    <p><strong>Recommendation:</strong> {result.recommendation}</p>
                </div>
            )}
        </div>
    );
}