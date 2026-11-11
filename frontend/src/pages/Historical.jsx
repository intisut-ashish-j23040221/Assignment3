import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  D3DailyCalendarHeatmap,
  D3MonthlyBarChart,
} from "../components/D3Charts";
import { Card, Field, PageGuideButton, PageHeading, SectionLabel } from "../components/ui";
import { fetchHistoricalAQI } from "../api/client";
import {
  EPA_AQI_CATEGORIES,
  getLocalDateString,
  getAQICategory,
} from "../utils/aqi";

const TABLE_PAGE_SIZE = 50;
const HISTORY_START_DATE = "2021-01-01";

/**
 * Historical Page
 * Interactive exploration of observed daily AQI records (2021–2026) and
 * post-coverage AQI regression projections via D3 calendar heatmaps,
 * grouped monthly bar charts, and a paginated detail table.
 */
export default function Historical({ onOpenPageGuide }) {
  const currentDate = useMemo(() => getLocalDateString(), []);
  const yearPresets = useMemo(
    () =>
      Array.from(
        { length: Number(currentDate.slice(0, 4)) - 2021 + 1 },
        (_, index) => 2021 + index,
      ),
    [currentDate],
  );
  const [view, setView] = useState("monthly");
  const [location, setLocation] = useState("California");
  const [from, setFrom] = useState(HISTORY_START_DATE);
  const [to, setTo] = useState(() => getLocalDateString());

  const [dView, setDView] = useState(view);
  const [dLocation, setDLocation] = useState(location);
  const [dFrom, setDFrom] = useState(from);
  const [dTo, setDTo] = useState(to);

  const [historicalData, setHistoricalData] = useState([]);
  const [timelineWarnings, setTimelineWarnings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState("");
  const [selectedHeatmapDate, setSelectedHeatmapDate] = useState(null);
  const [tablePage, setTablePage] = useState(0);
  const dailyTableRef = useRef(null);
  const dailyTableHeadingRef = useRef(null);
  const invalidDateRange =
    !from ||
    !to ||
    from < HISTORY_START_DATE ||
    from > currentDate ||
    to < HISTORY_START_DATE ||
    to > currentDate ||
    from > to;
  const updating = loading || location !== dLocation || from !== dFrom || to !== dTo || view !== dView;
  const dailyRecords = historicalData.filter((record) =>
    record &&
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
    setTablePage(0);
  }, [selectedHeatmapDate, dLocation, dFrom, dTo]);

  useEffect(() => {
    if (!selectedHeatmapDate || !dailyTableRef.current) return;
    dailyTableRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    dailyTableHeadingRef.current?.focus({ preventScroll: true });
  }, [selectedHeatmapDate]);

  // Load the processed historical daily AQI records from FastAPI with AbortController cancellation.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setDataError("");
    if (
      !dFrom ||
      !dTo ||
      dFrom < HISTORY_START_DATE ||
      dFrom > currentDate ||
      dTo < HISTORY_START_DATE ||
      dTo > currentDate ||
      dFrom > dTo
    ) {
      setLoading(false);
      setDataError("Select dates from January 1, 2021 through today, with From on or before To.");
      setHistoricalData([]);
      setTimelineWarnings([]);
      return () => {
        controller.abort();
      };
    }

    fetchHistoricalAQI(dLocation, dFrom, dTo, controller.signal)
      .then((hRes) => {
        if (!controller.signal.aborted) {
          setHistoricalData(hRes.items);
          setTimelineWarnings(hRes.warnings);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (err.name !== "AbortError") {
          setDataError(err.message || "Unable to load EPA dataset records.");
          setHistoricalData([]);
          setTimelineWarnings([]);
          setLoading(false);
        }
      });
    return () => {
      controller.abort();
    };
  }, [dLocation, dFrom, dTo, currentDate]);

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
      };
      month.record_count += 1;
      month.avg_aqi += Number(record.daily_aqi) || 0;
      month.max_aqi = Math.max(month.max_aqi, Number(record.daily_aqi) || 0);
      months[monthNum] = month;
      return months;
    }, {}),
  )
    .map((month) => ({
      ...month,
      avg_aqi: Number((month.avg_aqi / month.record_count).toFixed(1)),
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
  const observedCount = dailyRecords.filter((record) => record.data_kind === "observed").length;
  const projectedCount = dailyRecords.filter(
    (record) => record.data_kind === "seasonal_projection",
  ).length;
  const tableRecords = selectedHeatmapDate
    ? dailyRecords.filter((record) => record.date === selectedHeatmapDate)
    : dailyRecords;
  const pageCount = Math.max(1, Math.ceil(tableRecords.length / TABLE_PAGE_SIZE));
  const visibleTableRecords = tableRecords.slice(
    tablePage * TABLE_PAGE_SIZE,
    (tablePage + 1) * TABLE_PAGE_SIZE,
  );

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
            <Field label="From" hint="Actual data begins 2021-01-01">
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                min={HISTORY_START_DATE}
                max={currentDate}
                className="border border-gray-400 text-sm px-3 w-full min-h-[44px]"
              />
            </Field>
            <Field label="To" hint={`Projected values available through ${currentDate}`}>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                min={HISTORY_START_DATE}
                max={currentDate}
                className="border border-gray-400 text-sm px-3 w-full min-h-[44px]"
              />
            </Field>
          </div>
          <div className="flex flex-wrap gap-2" aria-label="Date range presets">
            {[
              ["2021–today", HISTORY_START_DATE, currentDate],
              ...yearPresets.map((year) => [
                `Year ${year}`,
                `${year}-01-01`,
                year === Number(currentDate.slice(0, 4)) ? currentDate : `${year}-12-31`,
              ]),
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
              Select dates from January 1, 2021 through today, with From on or before To.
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
            Values through each state's latest available date are observed dataset records; later dates use AQI-history regression projections.
          </p>
        </div>
      </Card>

      {/* 3 KPI Cards */}
      <div className="flex flex-col md:grid md:grid-cols-5 gap-3 mb-3">
        {[
          { label: "Average AQI", value: averageAqi === null ? "—" : averageAqi.toFixed(1), sub: "Observed + projected rows" },
          { label: "Peak AQI", value: peakAqi === null ? "—" : peakAqi.toFixed(1), sub: "Observed + projected rows" },
          { label: "Observed rows", value: String(observedCount), sub: "Actual processed data through the latest available date" },
          { label: "Projected rows", value: String(projectedCount), sub: "AQI-history regression estimates" },
          { label: "High AQI days", value: String(exceedanceDays), sub: "AQI > 100" },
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
        {timelineWarnings.length > 0 && (
          <p className="mb-3 text-xs text-amber-800" role="status">
            {timelineWarnings.join(" ")}
          </p>
        )}
        <SectionLabel>
          {dView === "monthly"
            ? "Historical AQI Trend — Monthly View"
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
              Each cell represents an observed or projected daily value. For combined states, cell color uses the maximum state AQI and the tooltip lists values by state.
            </p>
            <p className="mb-2 text-xs text-gray-600 md:hidden">
              Scroll the calendar horizontally to inspect dates on a small screen.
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
            {dailyRecords.length ? (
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
                  Daily AQI Records {selectedHeatmapDate ? `— ${selectedHeatmapDate}` : ""}
                </h3>
                <div className="flex items-center gap-3 text-xs text-gray-600">
                  <span>{tableRecords.length} record{tableRecords.length === 1 ? "" : "s"}</span>
                  {tableRecords.length > TABLE_PAGE_SIZE && (
                    <>
                      <span>Page {tablePage + 1} of {pageCount}</span>
                      <button
                        type="button"
                        disabled={tablePage === 0}
                        onClick={() => setTablePage((page) => page - 1)}
                        className="min-h-[36px] px-2 text-brand-header underline disabled:text-gray-400"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={tablePage + 1 >= pageCount}
                        onClick={() => setTablePage((page) => page + 1)}
                        className="min-h-[36px] px-2 text-brand-header underline disabled:text-gray-400"
                      >
                        Next
                      </button>
                    </>
                  )}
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
              <div className="max-h-80 overflow-auto border border-gray-300">
                <table aria-label="Daily AQI records and pollutant details" className="min-w-[1500px] w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-gray-100 text-brand-header">
                    <tr>
                      {[
                        "Date",
                        "State",
                        "Data source",
                        "AQI",
                        "Category",
                        "High AQI alert",
                        "PM2.5 mean / max",
                        "PM10 mean / max",
                        "Ozone mean / max",
                        "NO2 mean / max",
                        "SO2 mean / max",
                        "Model",
                      ].map((heading) => (
                        <th key={heading} scope="col" className="border border-gray-300 px-3 py-2 font-semibold">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleTableRecords.map((record, index) => {
                      const severity = getAQICategory(record.daily_aqi);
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
                          <td className="border border-gray-200 px-3 py-2 whitespace-nowrap">
                            {record.data_kind === "observed"
                              ? "Observed dataset"
                              : record.model_version === "aqi-history-rf-2021-2026-v3"
                                ? `AQI regression projection (context n=${record.baseline_sample_count})`
                                : `Seasonal estimate (n=${record.baseline_sample_count})`}
                          </td>
                          <td className="border border-gray-200 px-3 py-2 font-semibold">
                            {Number(record.daily_aqi).toFixed(1)}
                          </td>
                          <td className="border border-gray-200 px-3 py-2">
                            <span
                              className="inline-block px-1.5 py-0.5"
                              style={{ backgroundColor: severity.color, color: severity.text }}
                            >
                              {severity.label}
                            </span>
                          </td>
                          <td className="border border-gray-200 px-3 py-2">
                            {record.high_aqi_alert ? "Yes" : "No"}
                          </td>
                          {["pm25", "pm10", "o3", "no2", "so2"].map((key) => {
                            const reading = record.pollutants?.[key];
                            return (
                              <td key={key} className="border border-gray-200 px-3 py-2 whitespace-nowrap">
                                {reading
                                  ? `${reading.mean.toFixed(2)} / ${reading.max.toFixed(2)} ${reading.unit}`
                                  : "—"}
                              </td>
                            );
                          })}
                          <td className="border border-gray-200 px-3 py-2 whitespace-nowrap">
                            {record.model_version || "—"}
                          </td>
                        </tr>
                      );
                    })}
                    {tableRecords.length === 0 && (
                      <tr>
                        <td colSpan={12} className="px-3 py-5 text-center text-gray-500">
                          {selectedHeatmapDate
                            ? "No AQI rows for the selected date."
                            : "No AQI records are available for this filter."}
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
          Dates covered by the processed dataset are actual values. Later AQI values are
          regression projections trained on 2021–2026 AQI values, location, and calendar patterns.
          Pollutant averages shown are context only, not model inputs or measured data.
          Switch between Daily and Monthly views to adjust granularity.
        </p>
      </Card>
    </div>
  );
}

// ─── HISTORICAL PAGE ──────────────────────────────────────────────────────────
