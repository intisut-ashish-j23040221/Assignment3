// frontend/src/components/InputForm.jsx
import React, { useState } from 'react';
import { submitPredictionRequest, saveUserProfile } from '../api/client';

export default function InputForm({ onPredictionSuccess, initialData = null }) {
    const [formData, setFormData] = useState({
        age: initialData?.age || 42,
        bmi: initialData?.bmi || 24.5,
        is_female: initialData?.is_female || 0,
        has_asthma: initialData?.has_asthma || 0,
        has_copd: initialData?.has_copd || 0,
        has_heart_disease: initialData?.has_heart_disease || 0,
        has_hypertension: initialData?.has_hypertension || 0,
        has_diabetes: initialData?.has_diabetes || 0,
        is_smoker: initialData?.is_smoker || 0,
        state: initialData?.state || 'California',
        pm25: initialData?.pm25 || 18.0,
        no2: initialData?.no2 || 14.0,
        so2: initialData?.so2 || 2.5,
        o3: initialData?.o3 || 38.0,
        auto_predict_aqi: true,
        daily_aqi_exposure: initialData?.daily_aqi_exposure || 75.0,
    });

    const [errors, setErrors] = useState({});
    const [loading, setLoading] = useState(false);
    const [serverError, setServerError] = useState('');
    const [syncSuccess, setSyncSuccess] = useState('');

    // Strict Client-Side Validation
    const validate = () => {
        const newErrors = {};
        const ageNum = parseInt(formData.age, 10);
        if (isNaN(ageNum) || ageNum < 18 || ageNum > 85) {
            newErrors.age = 'Age must be between 18 and 85 years (CDC NHIS study cohort bounds).';
        }
        const bmiNum = parseFloat(formData.bmi);
        if (isNaN(bmiNum) || bmiNum < 10.0 || bmiNum > 70.0) {
            newErrors.bmi = 'BMI must be within 10.0 to 70.0.';
        }
        if (formData.daily_aqi_exposure < 0 || formData.daily_aqi_exposure > 500) {
            newErrors.daily_aqi_exposure = 'Estimated AQI must be between 0 and 500.';
        }
        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setFormData((prev) => ({
            ...prev,
            [name]: type === 'checkbox' ? (checked ? 1 : 0) : (type === 'number' ? (parseFloat(value) || '') : value),
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setServerError('');
        setSyncSuccess('');
        if (!validate()) return;

        setLoading(true);
        try {
            // 1. Submit prediction request to FastAPI
            const response = await submitPredictionRequest(formData);

            // 2. Also persist profile to server via RESTful PUT endpoint
            try {
                await saveUserProfile('default', {
                    id: 'default',
                    name: 'Current Patient',
                    health: {
                        age: parseInt(formData.age, 10),
                        bmi: parseFloat(formData.bmi),
                        is_female: parseInt(formData.is_female, 10) || 0,
                        has_asthma: formData.has_asthma,
                        has_copd: formData.has_copd,
                        has_heart_disease: formData.has_heart_disease,
                        has_hypertension: formData.has_hypertension,
                        has_diabetes: formData.has_diabetes,
                        is_smoker: formData.is_smoker,
                    },
                    preferred_state: formData.state,
                });
                setSyncSuccess('Profile synchronized with FastAPI server (PUT /api/profile/default).');
            } catch (putErr) {
                console.warn('Profile sync warning:', putErr);
            }

            if (onPredictionSuccess) {
                onPredictionSuccess(response);
            }
        } catch (err) {
            setServerError(err.message || 'Error communicating with AI prediction server.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="bg-white border border-gray-200 rounded-lg p-5 shadow-sm">
            <div className="border-b border-gray-100 pb-3 mb-4">
                <h2 className="text-base font-semibold text-brand-header">Personal Health & Exposure Assessment</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                    CDC NHIS survey calibrated biomarkers + US EPA ambient exposure inputs.
                </p>
            </div>

            {serverError && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded">
                    ⚠️ {serverError}
                </div>
            )}

            {syncSuccess && (
                <div className="mb-4 p-2 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded">
                    ✓ {syncSuccess}
                </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
                {/* Demographics */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Age (18–85) <span className="text-red-500">*</span>
                        </label>
                        <input
                            type="number"
                            name="age"
                            value={formData.age}
                            onChange={handleChange}
                            className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-brand-header"
                        />
                        {errors.age && <p className="text-red-600 text-[11px] mt-1">{errors.age}</p>}
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                            BMI Index (10.0–70.0) <span className="text-red-500">*</span>
                        </label>
                        <input
                            type="number"
                            step="0.1"
                            name="bmi"
                            value={formData.bmi}
                            onChange={handleChange}
                            className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-brand-header"
                        />
                        {errors.bmi && <p className="text-red-600 text-[11px] mt-1">{errors.bmi}</p>}
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">Biological Sex</label>
                        <select
                            name="is_female"
                            value={formData.is_female}
                            onChange={handleChange}
                            className="w-full border border-gray-300 rounded px-3 py-2 text-sm bg-white focus:outline-none focus:border-brand-header"
                        >
                            <option value={0}>Male</option>
                            <option value={1}>Female</option>
                        </select>
                    </div>
                </div>

                {/* Chronic Conditions Checklist */}
                <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-2">
                        Diagnosed Chronic Medical Conditions (CDC NHIS Microdata):
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 bg-gray-50 p-3 rounded border border-gray-200">
                        <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                            <input
                                type="checkbox"
                                name="has_asthma"
                                checked={formData.has_asthma === 1}
                                onChange={handleChange}
                                className="rounded text-brand-header focus:ring-0"
                            />
                            Active Asthma
                        </label>
                        <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                            <input
                                type="checkbox"
                                name="has_copd"
                                checked={formData.has_copd === 1}
                                onChange={handleChange}
                                className="rounded text-brand-header focus:ring-0"
                            />
                            COPD / Emphysema
                        </label>
                        <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                            <input
                                type="checkbox"
                                name="has_hypertension"
                                checked={formData.has_hypertension === 1}
                                onChange={handleChange}
                                className="rounded text-brand-header focus:ring-0"
                            />
                            Hypertension
                        </label>
                        <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                            <input
                                type="checkbox"
                                name="has_heart_disease"
                                checked={formData.has_heart_disease === 1}
                                onChange={handleChange}
                                className="rounded text-brand-header focus:ring-0"
                            />
                            Heart Disease / MI
                        </label>
                        <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                            <input
                                type="checkbox"
                                name="has_diabetes"
                                checked={formData.has_diabetes === 1}
                                onChange={handleChange}
                                className="rounded text-brand-header focus:ring-0"
                            />
                            Diabetes
                        </label>
                        <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                            <input
                                type="checkbox"
                                name="is_smoker"
                                checked={formData.is_smoker === 1}
                                onChange={handleChange}
                                className="rounded text-brand-header focus:ring-0"
                            />
                            Active Smoker
                        </label>
                    </div>
                </div>

                {/* Environmental Location & Ambient Pollutants */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                    <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">EPA Target Benchmark State</label>
                        <select
                            name="state"
                            value={formData.state}
                            onChange={handleChange}
                            className="w-full border border-gray-300 rounded px-3 py-2 text-sm bg-white focus:outline-none focus:border-brand-header"
                        >
                            <option value="California">California</option>
                            <option value="Texas">Texas</option>
                            <option value="Illinois">Illinois</option>
                            <option value="New York">New York</option>
                        </select>
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Estimated Daily Ambient AQI (0–500)
                        </label>
                        <input
                            type="number"
                            name="daily_aqi_exposure"
                            value={formData.daily_aqi_exposure}
                            onChange={handleChange}
                            className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-brand-header"
                        />
                        {errors.daily_aqi_exposure && (
                            <p className="text-red-600 text-[11px] mt-1">{errors.daily_aqi_exposure}</p>
                        )}
                    </div>
                </div>

                <div className="pt-2">
                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full bg-[#294A70] hover:bg-[#1f3855] text-white font-medium py-2.5 px-4 rounded text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                        {loading ? (
                            <>
                                <span className="inline-block animate-spin">⏳</span> Running Multi-Modal AI Pipeline...
                            </>
                        ) : (
                            'Run Multi-Modal Prediction & Save Profile →'
                        )}
                    </button>
                </div>
            </form>
        </div>
    );
}