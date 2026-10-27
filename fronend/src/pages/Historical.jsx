import React, { useEffect, useRef, useState } from "react";
import {
  D3DailyCalendarHeatmap,
  D3HourlyExposureHeatmap,
  D3MonthlyBarChart,
} from "../components/D3Charts";
import { Card, Field, PageGuideButton, PageHeading, SectionLabel } from "../components/ui";
import { fetchHistoricalAQI } from "../api/client";
import {
  calculateSubIndexNO2,
  calculateSubIndexO3,
  calculateSubIndexPM10,
  calculateSubIndexPM25,
  calculateSubIndexSO2,
  EPA_AQI_CATEGORIES,
  getAQICategory,
} from "../utils/aqi";

function getDominantPollutant(record) {
  const candidates = [
    { name: "PM2.5", value: record.pm25, calculate: calculateSubIndexPM25 },
    { name: "PM10", value: record.pm10, calculate: calculateSubIndexPM10 },
    { name: "O3", value: record.o3, calculate: calculateSubIndexO3 },
    { name: "NO2", value: record.no2, calculate: calculateSubIndexNO2 },
    { name: "SO2", value: record.so2, calculate: calculateSubIndexSO2 },
  ]
    .filter(({ value }) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) && Number(value) >= 0)
    .map((pollutant) => ({
      ...pollutant,
      subIndex: pollutant.calculate(
        pollutant.name === "O3" ? Number(pollutant.value) / 1000 : Number(pollutant.value),
      ),
    }));

  if (!candidates.length) return "Unavailable";
  return candidates.reduce((dominant, pollutant) =>
    pollutant.subIndex > dominant.subIndex ? pollutant : dominant,
  ).name;
}

function getHourlyRecords(records) {
  if (!Array.isArray(records)) return [];

  const flattened = records.flatMap((record) => {
    const hourlyRows = record.hourly_records || record.hourly_data || record.hourly_readings || record.hourly;
    return Array.isArray(hourlyRows)
      ? hourlyRows.map((hourlyRow) => ({ ...record, ...hourlyRow }))
      : [record];
  });

  return flattened.flatMap((record) => {
    const timestamp = String(record.datetime || record.timestamp || record.observed_at || record.date || "");
    const date = timestamp.match(/\d{4}-\d{2}-\d{2}/)?.[0];
    const explicitHour = record.hour ?? record.hour_of_day ?? record.hour_index;
    const timestampHour = timestamp.match(/[T ](\d{1,2}):\d{2}/)?.[1];
    const rawHour = explicitHour ?? timestampHour;
    const hourMatch = String(rawHour ?? "").match(/^(\d{1,2})(?::\d{2})?$/);
    const hour = hourMatch ? Number(hourMatch[1]) : NaN;
    const rawAQI =
      record.hourly_aqi ??
      record.aqi ??
      record.aqi_value ??
      record.value ??
      (rawHour !== undefined ? record.daily_aqi : null);
    const aqi = Number(rawAQI);

    if (!date || !Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isFinite(aqi) || aqi < 0 || aqi > 500) {
      return [];
    }
    return [{ date, hour, aqi }];
  });
}

function isHourlyRecord(record) {
  return (
    (record.hour !== null && record.hour !== undefined) ||
    (record.hour_of_day !== null && record.hour_of_day !== undefined) ||
    (record.hour_index !== null && record.hour_index !== undefined) ||
    /[T ]\d{1,2}:\d{2}/.test(String(record.datetime || record.timestamp || record.observed_at || ''))
  );
}

export default function Historical({ onOpenPageGuide }) {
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
  const [selectedHeatmapDate, setSelectedHeatmapDate] = useState(null);
  const dailyTableRef = useRef(null);
  const dailyTableHeadingRef = useRef(null);
  const invalidDateRange =
    !from ||
    !to ||
    from < "2021-01-01" ||
    from > "2023-12-31" ||
    to < "2021-01-01" ||
    to > "2023-12-31" ||
    from > to;
  const updating = loading || location !== dLocation || from !== dFrom || to !== dTo || view !== dView;
  const dailyRecords = historicalData.filter((record) =>
    record &&
    !isHourlyRecord(record) &&
    /^\d{4}-\d{2}-\d{2}$/.test(record.date || "") &&
    record.daily_aqi !== null &&
    record.daily_aqi !== undefined &&
    record.daily_aqi !== "" &&
    Number.isFinite(Number(record.daily_aqi)) &&
    Number(record.daily_aqi) >= 0 &&
    Number(record.daily_aqi) <= 500,
  );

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

  useEffect(() => {
    setSelectedHeatmapDate(null);
  }, [dLocation, dFrom, dTo]);

  useEffect(() => {
    if (!selectedHeatmapDate || !dailyTableRef.current) return;
    dailyTableRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    dailyTableHeadingRef.current?.focus({ preventScroll: true });
  }, [selectedHeatmapDate]);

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
    dailyRecords.reduce((months, record) => {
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

  const averageAqi = dailyRecords.length
    ? dailyRecords.reduce((sum, record) => sum + Number(record.daily_aqi), 0) / dailyRecords.length
    : null;
  const peakAqi = dailyRecords.length
    ? Math.max(...dailyRecords.map((record) => Number(record.daily_aqi)))
    : null;
  const exceedanceDays = new Set(
    dailyRecords
      .filter((record) => Number(record.daily_aqi) > 100)
      .map((record) => record.date),
  ).size;
  const hourlyRecords = getHourlyRecords(historicalData);
  const tableRecords = selectedHeatmapDate
    ? dailyRecords.filter((record) => record.date === selectedHeatmapDate)
    : dailyRecords;

  const applyDatePreset = (startDate, endDate) => {
    setFrom(startDate);
    setTo(endDate);
  };

  const openPageGuide = () => {
    setView("daily");
    onOpenPageGuide?.();
  };

  const focusTableForDate = (date) => {
    setSelectedHeatmapDate(date);
  };

  return (
    <div>
      <PageHeading
        title="Historical Air Quality"
        breadcrumb="Home / Historical"
        action={<PageGuideButton onClick={openPageGuide} />}
      />

      {/* Filter Card */}
      <Card className="mb-3" data-tour="historical-filters">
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
          {dView === "monthly"
            ? "Historical AQI Trend — Monthly View"
            : hourlyRecords.length
              ? "Historical Hourly AQI Exposure"
              : "Daily AQI Calendar Heatmap"}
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
          <>
            <p className="mb-3 text-xs text-gray-600">
              {hourlyRecords.length
                ? "Cells summarize available AQI readings by hour and weekday. Hover or focus a cell to inspect the exact readings and dates."
                : "Each cell represents an observed date; dates without records remain blank. For combined states, cell color uses the maximum AQI and the tooltip lists readings by state."}
            </p>
            <div className="mb-3 flex flex-wrap gap-x-3 gap-y-1" aria-label="AQI category legend">
              {EPA_AQI_CATEGORIES.map((category) => (
                <span key={category.label} className="inline-flex items-center gap-1 text-[11px] text-gray-800">
                  <span
                    aria-hidden="true"
                    className="inline-block h-3 w-3 border border-gray-400"
                    style={{ backgroundColor: category.bg }}
                  />
                  {category.label}
                </span>
              ))}
            </div>
            {hourlyRecords.length ? (
              <D3HourlyExposureHeatmap data={hourlyRecords} height={260} />
            ) : dailyRecords.length ? (
              <div data-tour="daily-heatmap">
                <D3DailyCalendarHeatmap
                  data={dailyRecords}
                  height={320}
                  startDate={dFrom}
                  endDate={dTo}
                  selectedDate={selectedHeatmapDate}
                  onSelectDate={focusTableForDate}
                />
              </div>
            ) : (
              <p className="flex h-48 items-center justify-center text-xs text-gray-500 font-mono">
                No daily observations match the selected filters.
              </p>
            )}
            <section ref={dailyTableRef} className="mt-5 scroll-mt-4" data-tour="historical-table">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3
                  ref={dailyTableHeadingRef}
                  tabIndex={-1}
                  className="text-sm font-semibold text-brand-header focus:outline focus:outline-2 focus:outline-brand-secondary"
                >
                  Daily AQI Readings {selectedHeatmapDate ? `— ${selectedHeatmapDate}` : ""}
                </h3>
                <div className="flex items-center gap-3 text-xs text-gray-600">
                  <span>{tableRecords.length} record{tableRecords.length === 1 ? "" : "s"}</span>
                  {selectedHeatmapDate && (
                    <button
                      type="button"
                      onClick={() => setSelectedHeatmapDate(null)}
                      className="min-h-[36px] text-brand-header underline"
                    >
                      Show all dates
                    </button>
                  )}
                </div>
              </div>
              <p className="mb-2 text-[11px] text-gray-600">
                Dominant pollutant is derived as the pollutant with the highest available EPA concentration sub-index.
              </p>
              <div className="max-h-80 overflow-auto border border-gray-300">
                <table aria-label="Daily AQI readings" className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-gray-100 text-brand-header">
                    <tr>
                      {["Date", "State / Location", "AQI Score", "Dominant Pollutant", "Severity Level"].map((heading) => (
                        <th key={heading} scope="col" className="border border-gray-300 px-3 py-2 font-semibold">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {tableRecords.map((record, index) => {
                      const severity = getAQICategory(record.daily_aqi);
                      const dominant = record.dominant_pollutant || record.governing_pollutant || record.primary_pollutant || getDominantPollutant(record);
                      return (
                        <tr
                          key={`${record.date}-${record.state}-${index}`}
                          tabIndex={0}
                          aria-selected={selectedHeatmapDate === record.date}
                          onClick={() => setSelectedHeatmapDate(record.date)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              setSelectedHeatmapDate(record.date);
                            }
                          }}
                          className={`cursor-pointer focus:outline focus:outline-2 focus:outline-brand-secondary ${
                            selectedHeatmapDate === record.date ? "bg-brand-cta/10" : "hover:bg-gray-50"
                          }`}
                        >
                          <td className="border border-gray-200 px-3 py-2 whitespace-nowrap">{record.date}</td>
                          <td className="border border-gray-200 px-3 py-2">{record.state || "—"}</td>
                          <td className="border border-gray-200 px-3 py-2 font-semibold">{Number(record.daily_aqi).toFixed(1)}</td>
                          <td className="border border-gray-200 px-3 py-2">{dominant}</td>
                          <td className="border border-gray-200 px-3 py-2">
                            <span
                              className="inline-block px-1.5 py-0.5"
                              style={{ backgroundColor: severity.color, color: severity.text }}
                            >
                              {severity.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                    {tableRecords.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-3 py-5 text-center text-gray-500">
                          {selectedHeatmapDate
                            ? "No daily readings for the selected date."
                            : "No daily readings are available for this filter."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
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
