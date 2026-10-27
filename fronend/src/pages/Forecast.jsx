import React from "react";
import { D3HourlyLineChart } from "../components/D3Charts";
import { AQIScaleReference, Card, Field, PageGuideButton, PageHeading, PrimaryButton, SectionLabel, StatusBadge } from "../components/ui";

export default function Forecast({ onNavigate, profileSaved, hourlyData, onOpenPageGuide }) {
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
            <select className="border border-gray-400 text-sm px-3 bg-white w-full md:w-48 min-h-[44px]">
              <option>California</option>
              <option>Texas</option>
              <option>Illinois</option>
              <option>New York</option>
            </select>
          </Field>
        </div>
      </Card>

      {/* Predicted AQI Card */}
      <Card className="flex flex-col items-center justify-center text-center py-6 mb-3">
        <SectionLabel>Predicted AQI — Tomorrow</SectionLabel>
        <div className="text-6xl font-bold text-black my-2">118</div>
        <StatusBadge status="Unhealthy for Sensitive Groups" />
        <p className="text-xs text-black mt-2">Illustrative model output · Benchmark state dataset</p>
      </Card>

      <Card className="mb-3">
        <SectionLabel>Health Warning</SectionLabel>
        <p className="text-sm text-black leading-relaxed">
          The illustrative AQI value of 118 falls in the Unhealthy for Sensitive Groups range. Individuals with respiratory
          conditions such as asthma, as well as elderly individuals and children, should avoid
          prolonged outdoor exertion. Members of the general public may also begin to experience
          effects and are advised to take precautions.
        </p>
      </Card>

      <Card className="bg-gray-50 mb-3">
        <SectionLabel>What does this mean for me?</SectionLabel>
        <p className="text-xs text-black mb-3">
          Get personalised advice based on your health profile and planned activities.
        </p>
        <PrimaryButton onClick={handleAdvisory} className="w-full md:w-auto">
          {profileSaved ? "View My Advisory →" : "Set Up Health Profile →"}
        </PrimaryButton>
      </Card>

      {/* Pure D3 Hourly Curve */}
      <Card className="mb-3" data-tour="forecast-plot">
        <SectionLabel>Hourly Predicted AQI — Illustrative Profile</SectionLabel>
        <div style={{ width: "100%", height: 200 }}>
          <D3HourlyLineChart data={hourlyData} height={200} domain={[0, 500]} />
        </div>
      </Card>

      <Card className="bg-gray-50">
        <p className="text-xs text-black">
          The supplied backend provides historical observations but no live forecast endpoint. The chart above is illustrative and is not an EPA observation.
        </p>
      </Card>
    </div>
  );
}

// ─── PAGE 5: My Advisory (Wireframe Layout + Real AI & D3 Scatter) ─────────────
