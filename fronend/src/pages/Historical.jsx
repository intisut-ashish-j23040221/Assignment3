import React, { useEffect, useState } from "react";
import { D3HistoricalTimeline, D3MonthlyBarChart } from "../components/D3Charts";
import { Card, Field, PageHeading, SectionLabel } from "../components/ui";
import { fetchHistoricalAQI } from "../api/client";

export default function Historical() {
  const [view, setView] = useState("monthly");
  const [location, setLocation] = useState("California");
  const [from, setFrom] = useState("2021-01-01");
  const [to, setTo] = useState("2023-12-31");

  const [dView, setDView] = useState(view);
  const [dLocation, setDLocation] = useState(location);
  const [dFrom, setDFrom] = useState(from);
  const [dTo, setDTo] = useState(to);

  const [historicalData, setHistoricalData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState("");
  const invalidDateRange =
    !from ||
    !to ||
    from < "2021-01-01" ||
    from > "2023-12-31" ||
    to < "2021-01-01" ||
    to > "2023-12-31" ||
    from > to;
  const updating = loading || location !== dLocation || from !== dFrom || to !== dTo || view !== dView;

  // Debounced filter application
  useEffect(() => {
    const t = setTimeout(() => {
      setDView(view);
      setDLocation(location);
      setDFrom(from);
      setDTo(to);
    }, 400);
    return () => clearTimeout(t);
  }, [view, location, from, to]);

  // Load real EPA dataset records from FastAPI
  useEffect(() => {
    let active = true;
    setLoading(true);
    setDataError("");
    if (
      !dFrom ||
      !dTo ||
      dFrom < "2021-01-01" ||
      dFrom > "2023-12-31" ||
      dTo < "2021-01-01" ||
      dTo > "2023-12-31" ||
      dFrom > dTo
    ) {
      setLoading(false);
      setDataError("Select dates from January 1, 2021 through December 31, 2023, with From on or before To.");
      setHistoricalData([]);
      return () => {
        active = false;
      };
    }

    fetchHistoricalAQI(dLocation, dFrom, dTo, 5000)
      .then((hRes) => {
        if (active) {
          setHistoricalData(hRes);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setDataError(err.message || "Unable to load EPA dataset records.");
          setHistoricalData([]);
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, [dLocation, dFrom, dTo]);

  const monthlyBarData = Object.values(
    historicalData.reduce((months, record) => {
      const monthNum = Number(record.date.slice(5, 7));
      const monthName = new Date(Date.UTC(2021, monthNum - 1, 1)).toLocaleString("en-US", {
        month: "short",
        timeZone: "UTC",
      });
      const month = months[monthNum] || {
        month_num: monthNum,
        month_name: monthName,
        record_count: 0,
        avg_aqi: 0,
        max_aqi: 0,
        avg_pm25: 0,
        avg_o3: 0,
        avg_no2: 0,
      };
      month.record_count += 1;
      month.avg_aqi += Number(record.daily_aqi) || 0;
      month.max_aqi = Math.max(month.max_aqi, Number(record.daily_aqi) || 0);
      month.avg_pm25 += Number(record.pm25) || 0;
      month.avg_o3 += Number(record.o3) || 0;
      month.avg_no2 += Number(record.no2) || 0;
      months[monthNum] = month;
      return months;
    }, {}),
  )
    .map((month) => ({
      ...month,
      avg_aqi: Number((month.avg_aqi / month.record_count).toFixed(1)),
      avg_pm25: Number((month.avg_pm25 / month.record_count).toFixed(2)),
      avg_o3: Number((month.avg_o3 / month.record_count).toFixed(2)),
      avg_no2: Number((month.avg_no2 / month.record_count).toFixed(2)),
    }))
    .sort((a, b) => a.month_num - b.month_num);

  const averageAqi = historicalData.length
    ? historicalData.reduce((sum, record) => sum + Number(record.daily_aqi), 0) / historicalData.length
    : null;
  const peakAqi = historicalData.length
    ? Math.max(...historicalData.map((record) => Number(record.daily_aqi)))
    : null;
  const exceedanceDays = new Set(
    historicalData
      .filter((record) => Number(record.daily_aqi) > 100)
      .map((record) => record.date),
  ).size;

  const applyDatePreset = (startDate, endDate) => {
    setFrom(startDate);
    setTo(endDate);
  };

  return (
    <div>
      <PageHeading title="Historical Air Quality" breadcrumb="Home / Historical" />

      {/* Filter Card */}
      <Card className="mb-3">
        <SectionLabel>Filters</SectionLabel>
        <div className="flex flex-col gap-3 mt-2">
          <Field label="Location / Benchmark State">
            <select
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="border border-gray-400 text-sm px-3 bg-white w-full min-h-[44px]"
            >
              <option value="California">California</option>
              <option value="Texas">Texas</option>
              <option value="Illinois">Illinois</option>
              <option value="New York">New York</option>
              <option value="All 4 Benchmark States (Combined)">All 4 Benchmark States (Combined)</option>
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="From" hint="Dataset range: 2021-01-01 to 2023-12-31">
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                min="2021-01-01"
                max="2023-12-31"
                className="border border-gray-400 text-sm px-3 w-full min-h-[44px]"
              />
            </Field>
            <Field label="To" hint="Dataset range: 2021-01-01 to 2023-12-31">
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                min="2021-01-01"
                max="2023-12-31"
                className="border border-gray-400 text-sm px-3 w-full min-h-[44px]"
              />
            </Field>
          </div>
          <div className="flex flex-wrap gap-2" aria-label="Date range presets">
            {[
              ["Full 3 Years (2021–2023)", "2021-01-01", "2023-12-31"],
              ["Year 2021", "2021-01-01", "2021-12-31"],
              ["Year 2022", "2022-01-01", "2022-12-31"],
              ["Year 2023", "2023-01-01", "2023-12-31"],
            ].map(([label, startDate, endDate]) => (
              <button
                key={label}
                type="button"
                onClick={() => applyDatePreset(startDate, endDate)}
                className="border border-brand-header bg-white px-3 min-h-[36px] text-xs text-brand-header hover:bg-brand-header/10"
              >
                {label}
              </button>
            ))}
          </div>
          {invalidDateRange && (
            <p className="text-xs text-red-600" role="alert">
              Select dates within January 1, 2021–December 31, 2023, with From on or before To.
            </p>
          )}
          <div>
            <label className="block text-xs text-brand-header font-medium mb-1">View</label>
            <div className="flex border border-gray-400 overflow-hidden w-full">
              {["daily", "monthly"].map((v) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  className={`flex-1 text-xs min-h-[44px] capitalize font-medium ${
                    view === v ? "bg-gray-700 text-white" : "bg-white text-black hover:bg-gray-100"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
          <p className="text-xs text-black italic">
            Chart and figures update automatically from processed_daily_aqi_2021_2023.csv.
          </p>
        </div>
      </Card>

      {/* 3 KPI Cards */}
      <div className="flex flex-col md:grid md:grid-cols-3 gap-3 mb-3">
        {[
          { label: "Average AQI", value: averageAqi === null ? "—" : averageAqi.toFixed(1), sub: "Filtered EPA records" },
          { label: "Peak Recorded AQI", value: peakAqi === null ? "—" : peakAqi.toFixed(0), sub: "Filtered EPA records" },
          { label: "High AQI Exceedance Days (AQI > 100)", value: String(exceedanceDays), sub: "Distinct calendar days" },
        ].map((k) => (
          <Card key={k.label} className="flex items-center justify-between md:flex-col md:text-center md:py-4">
            <div>
              <SectionLabel>{k.label}</SectionLabel>
              <p className="text-xs text-black md:hidden">{k.sub}</p>
            </div>
            <div className="text-right md:text-center">
              <div className="text-3xl font-bold text-black">{k.value}</div>
              <p className="text-xs text-black hidden md:block mt-1">{k.sub}</p>
            </div>
          </Card>
        ))}
      </div>

      {/* Main Chart Slot: Pure D3 Visualizations */}
      <Card className="mb-3">
        <SectionLabel>
          Historical AQI Trend — {dView.charAt(0).toUpperCase() + dView.slice(1)} View
          {updating && (
            <span className="text-xs font-normal text-brand-cta ml-2" role="status">UPDATING...</span>
          )}
        </SectionLabel>

        {dataError ? (
          <div className="h-64 flex items-center justify-center text-xs text-red-700 font-mono" role="alert">
            {dataError}
          </div>
        ) : loading ? (
          <div className="h-64 flex items-center justify-center text-xs text-gray-500 font-mono">
            Loading EPA dataset records...
          </div>
        ) : dView === "daily" ? (
          historicalData.length ? (
            <D3HistoricalTimeline data={historicalData} height={320} />
          ) : (
            <p className="h-64 flex items-center justify-center text-xs text-gray-500 font-mono">No records match the selected filters.</p>
          )
        ) : (
          monthlyBarData.length ? (
            <D3MonthlyBarChart data={monthlyBarData} height={280} />
          ) : (
            <p className="h-64 flex items-center justify-center text-xs text-gray-500 font-mono">No records match the selected filters.</p>
          )
        )}
      </Card>

      <Card className="bg-gray-50">
        <p className="text-xs text-black">
          Inspect data trends to identify seasonal patterns, anomaly periods, and long-term changes
          in air quality. Switch between Daily and Monthly views to adjust granularity.
        </p>
      </Card>
    </div>
  );
}

// ─── PAGE 3: Tomorrow's Forecast ──────────────────────────────────────────────
