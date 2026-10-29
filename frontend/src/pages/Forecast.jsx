import React, { useState } from "react";
import {
  AQIScaleReference,
  Card,
  Field,
  PageGuideButton,
  PageHeading,
  PrimaryButton,
  SectionLabel,
  StatusBadge,
} from "../components/ui";
import { D3HourlyLineChart } from "../components/D3Charts";

export default function Forecast({ onNavigate, profileSaved, hourlyData, onOpenPageGuide }) {
  const [location, setLocation] = useState("California");
  const handleAdvisory = () => onNavigate(profileSaved ? "advisory" : "profile");

  return (
    <div>
      <PageHeading
        title="Tomorrow's Forecast"
        breadcrumb="Home / Tomorrow's Forecast"
        action={<PageGuideButton onClick={onOpenPageGuide} />}
      />
      <AQIScaleReference />

      <Card className="mb-3">
        <SectionLabel>Location</SectionLabel>
        <div className="mt-2">
          <Field label="Select Location">
            <select
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              className="min-h-[44px] w-full border border-gray-400 bg-white px-3 text-sm md:w-48"
            >
              <option>California</option>
              <option>Texas</option>
              <option>Illinois</option>
              <option>New York</option>
            </select>
          </Field>
        </div>
      </Card>

      <Card className="mb-3 flex flex-col items-center justify-center py-6 text-center">
        <SectionLabel>Predicted AQI — Tomorrow</SectionLabel>
        <div className="my-2 text-6xl font-bold text-black">118</div>
        <StatusBadge status="Unhealthy for Sensitive Groups" />
        <p className="mt-2 text-xs text-black">
          Illustrative model output · Not a state-specific forecast
        </p>
      </Card>

      <Card className="mb-3">
        <SectionLabel>Health Warning</SectionLabel>
        <p className="text-sm leading-relaxed text-black">
          The illustrative AQI value of 118 falls in the Unhealthy for Sensitive Groups range.
          Individuals with respiratory conditions such as asthma, as well as elderly individuals
          and children, should avoid prolonged outdoor exertion. This example is not a measured
          reading or a forecast for {location}.
        </p>
      </Card>

      <Card className="mb-3 bg-gray-50">
        <SectionLabel>What does this mean for me?</SectionLabel>
        <p className="mb-3 text-xs text-black">
          Get rule-based guidance based on your health profile and estimated AQI exposure.
        </p>
        <PrimaryButton onClick={handleAdvisory} className="w-full md:w-auto">
          {profileSaved ? "View My Advisory →" : "Set Up Health Profile →"}
        </PrimaryButton>
      </Card>

      <Card className="mb-3" data-tour="forecast-plot">
        <SectionLabel>Hourly Predicted AQI — Illustrative Profile</SectionLabel>
        <div className="h-[200px] w-full">
          <D3HourlyLineChart data={hourlyData} height={200} domain={[0, 500]} />
        </div>
      </Card>

      <Card className="bg-gray-50">
        <p className="text-xs text-black">
          The connected backend provides historical observations but no live forecast endpoint.
          The value and chart are illustrative only and are not EPA observations.
        </p>
      </Card>
    </div>
  );
}
