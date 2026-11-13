// frontend/src/components/D3Charts.jsx
import React, { useRef, useEffect, useId, useMemo, useState } from 'react';
import * as d3 from 'd3';
import { EPA_AQI_CATEGORIES, getAQICategory } from '../utils/aqi';

const EMPTY_ARRAY = [];
const POLLUTANT_FULL_NAMES = {
    'PM2.5': 'Fine Particles',
    PM10: 'Coarse Particles',
    O3: 'Ground-level Ozone',
    NO2: 'Nitrogen Dioxide',
    SO2: 'Sulfur Dioxide',
};

function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatPollutantUnit(unit) {
    return unit === 'ug/m3' || unit === 'µg/m3' ? 'µg/m³' : unit;
}

function parseIsoDateLocal(dateValue) {
    if (dateValue instanceof Date) return dateValue;
    if (typeof dateValue === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
        const [year, month, day] = dateValue.split('-').map(Number);
        return new Date(year, month - 1, day);
    }
    return new Date(dateValue);
}

function useContainerWidth(containerRef) {
    const [width, setWidth] = useState(0);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return undefined;

        const updateWidth = (nextWidth) => {
            const measuredWidth = Math.floor(nextWidth);
            setWidth(current => current === measuredWidth ? current : measuredWidth);
        };
        updateWidth(container.getBoundingClientRect().width);

        if (typeof ResizeObserver === 'undefined') {
            const handleResize = () => updateWidth(container.getBoundingClientRect().width);
            window.addEventListener('resize', handleResize);
            return () => window.removeEventListener('resize', handleResize);
        }

        const observer = new ResizeObserver(entries => {
            const entry = entries[0];
            if (entry) updateWidth(entry.contentRect.width);
        });
        observer.observe(container);
        return () => observer.disconnect();
    }, [containerRef]);

    return width;
}

function positionTooltip(tooltip, container, pointerX, pointerY, offsetY = 28) {
    const node = tooltip.node();
    const maxLeft = Math.max(0, container.clientWidth - (node?.offsetWidth || 0));
    const maxTop = Math.max(0, container.clientHeight - (node?.offsetHeight || 0));
    const left = Math.max(0, Math.min(pointerX + 12, maxLeft));
    const top = Math.max(0, Math.min(pointerY - offsetY, maxTop));

    tooltip
        .style('left', `${left}px`)
        .style('top', `${top}px`);
}

function getTooltipPosition(event, container) {
    if (event.type !== 'focus' && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
        return d3.pointer(event, container);
    }

    const bounds = event.currentTarget.getBoundingClientRect();
    const containerBounds = container.getBoundingClientRect();
    return [
        bounds.left - containerBounds.left + bounds.width / 2,
        bounds.top - containerBounds.top + bounds.height / 2,
    ];
}

function showTooltip(tooltip, container, event, html, offsetY = 28) {
    const [pointerX, pointerY] = getTooltipPosition(event, container);
    tooltip.style('opacity', 1).html(html);
    positionTooltip(tooltip, container, pointerX, pointerY, offsetY);
}

function formatCell(value) {
    if (value === null || value === undefined) return '—';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
}

function formatTooltipNumber(value) {
    const number = Number(value);
    return value !== null && value !== undefined && value !== '' && Number.isFinite(number)
        ? number.toFixed(2)
        : '—';
}

function formatPollutantReading(reading) {
    if (!reading) return '—';
    return `${Number(reading.mean).toFixed(2)} / ${Number(reading.max).toFixed(2)} ${reading.unit}`;
}

function InteractiveChartFrame({ data, rowKey, columns, height, renderChart, title }) {
    const chartData = Array.isArray(data) ? data : [];
    const [selectedKey, setSelectedKey] = useState(null);
    const [modalOpen, setModalOpen] = useState(false);
    const [tableOpen, setTableOpen] = useState(false);
    const chartId = useId().replace(/:/g, '');

    useEffect(() => {
        if (!modalOpen) return undefined;
        const handleKeyDown = (event) => {
            if (event.key === 'Escape') setModalOpen(false);
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [modalOpen]);

    const handleContextMenu = (event) => {
        event.preventDefault();
        setModalOpen(true);
    };

    const handleChartKeyDown = (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            setModalOpen(true);
        }
    };

    const renderRows = (inModal = false) => (
        <div className={inModal ? 'h-full overflow-auto' : 'max-h-72 overflow-auto'}>
            <table aria-label={`${title} data`} className="w-full border-collapse text-left text-xs">
                <caption className="sr-only">{title} chart data</caption>
                <thead className="sticky top-0 bg-gray-100 text-brand-header">
                    <tr>
                        {columns.map((column) => (
                            <th key={column.key} scope="col" className="border border-gray-300 px-2 py-1.5 font-semibold">
                                {column.label}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {chartData.map((row, index) => {
                        const key = rowKey(row, index);
                        const isSelected = selectedKey === key;
                        return (
                            <tr
                                key={key}
                                tabIndex={0}
                                aria-selected={isSelected}
                                onClick={() => setSelectedKey(key)}
                                onKeyDown={(event) => {
                                    if (event.key === 'Enter' || event.key === ' ') {
                                        event.preventDefault();
                                        setSelectedKey(key);
                                    }
                                }}
                                className={`cursor-pointer focus:outline focus:outline-2 focus:outline-brand-secondary ${
                                    isSelected ? 'bg-brand-cta/20' : 'hover:bg-gray-100'
                                }`}
                            >
                                {columns.map((column) => {
                                    const value = column.getValue ? column.getValue(row) : row[column.key];
                                    const displayValue = column.format ? column.format(value) : formatCell(value);
                                    return (
                                        <td key={column.key} className="border border-gray-200 px-2 py-1.5 whitespace-nowrap">
                                            {displayValue}
                                        </td>
                                    );
                                })}
                            </tr>
                        );
                    })}
                    {chartData.length === 0 && (
                        <tr>
                            <td colSpan={columns.length} className="px-3 py-5 text-center text-gray-500">
                                No data available.
                            </td>
                        </tr>
                    )}
                </tbody>
            </table>
        </div>
    );

    return (
        <>
            <div
                role="group"
                aria-label={`${title} chart. Focus this chart and press Enter to open the expanded view; right-click to open the chart and data table.`}
                tabIndex={0}
                onContextMenu={handleContextMenu}
                onKeyDown={handleChartKeyDown}
                className="relative w-full focus:outline focus:outline-2 focus:outline-brand-secondary"
            >
                {renderChart(height, selectedKey, setSelectedKey, chartId)}
            </div>
            <details
                className="mt-2 border border-gray-200 bg-white"
                onToggle={(event) => setTableOpen(event.currentTarget.open)}
            >
                <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-brand-header">
                    View chart data table ({chartData.length} rows)
                </summary>
                {tableOpen && renderRows()}
            </details>
            {modalOpen && (
                <div
                    className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-3 md:p-6"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) setModalOpen(false);
                    }}
                >
                    <section
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={`${chartId}-dialog-title`}
                        className="flex max-h-[95vh] w-full max-w-7xl flex-col border-2 border-brand-header bg-white shadow-2xl"
                        onContextMenu={handleContextMenu}
                    >
                        <header className="flex items-center justify-between gap-3 border-b border-gray-200 bg-brand-header px-4 py-3">
                            <h2 id={`${chartId}-dialog-title`} className="font-heading text-sm font-semibold text-white">
                                {title} — Expanded Chart & Data
                            </h2>
                            <button
                                type="button"
                                onClick={() => setModalOpen(false)}
                                className="min-h-[40px] border border-white/60 px-4 text-sm text-white hover:bg-white/10"
                            >
                                Close
                            </button>
                        </header>
                        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden p-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                            <div className="min-h-0 overflow-auto border border-gray-200 p-2">
                                {renderChart(Math.max(height, 560), selectedKey, setSelectedKey, `${chartId}-large`)}
                            </div>
                            <div className="min-h-0 overflow-hidden border border-gray-200">
                                {renderRows(true)}
                            </div>
                        </div>
                    </section>
                </div>
            )}
        </>
    );
}

// ==============================================================================
// CHART 1: Pure D3 Multi-Series Timeline with Brush & Zoom and EPA Bands
// ==============================================================================

function HistoricalTimelineChart({ data = [], height = 340, selectedKey, onSelect, chartId }) {
    const containerRef = useRef(null);
    const svgRef = useRef(null);
    const tooltipRef = useRef(null);
    const containerWidth = useContainerWidth(containerRef);

    useEffect(() => {
        if (!svgRef.current) return;

        const svg = d3.select(svgRef.current);
        // Wipe stale SVG elements first
        svg.selectAll('*').remove();

        // Early return after wiping canvas if data is empty
        if (!data || data.length === 0) return;

        const width = containerWidth;
        if (width <= 0) return;
        const margin = { top: 20, right: 25, bottom: 85, left: 45 };
        const margin2 = { top: height - 60, right: 25, bottom: 25, left: 45 };
        const innerWidth = width - margin.left - margin.right;
        const innerHeight = height - margin.top - margin.bottom;
        const height2 = height - margin2.top - margin2.bottom;

        // Parse dates in local browser time so d3.scaleTime() ticks and tooltips align across timezones
        const parsedData = data.map(d => ({
            ...d,
            parsedDate: d.parsedDate instanceof Date ? d.parsedDate : parseIsoDateLocal(d.date),
            formattedDate: typeof d.date === 'string' ? d.date : d3.timeFormat('%Y-%m-%d')(parseIsoDateLocal(d.date)),
        })).sort((a, b) => a.parsedDate - b.parsedDate || String(a.state || '').localeCompare(String(b.state || '')));

        // Aggregate by date when multiple states are present so the primary timeline path never zig-zags
        const stateGroups = d3.group(parsedData, d => d.state || 'Default');
        const isMultiState = stateGroups.size > 1;
        const primarySeries = isMultiState
            ? Array.from(
                d3.rollup(
                    parsedData,
                    records => {
                        const maxRecord = records.reduce((best, r) => (r.daily_aqi > best.daily_aqi ? r : best), records[0]);
                        return {
                            ...maxRecord,
                            state: `All States Max (${maxRecord.state})`,
                        };
                    },
                    d => d.formattedDate,
                ).values(),
            ).sort((a, b) => a.parsedDate - b.parsedDate)
            : parsedData;

        svg.attr('viewBox', `0 0 ${width} ${height}`)
           .attr('width', '100%')
           .attr('height', height);

        // Tooltip selection
        const tooltip = d3.select(tooltipRef.current);

        const clipId = `clip-timeline-${chartId}`;
        svg.append('defs').append('clipPath')
            .attr('id', clipId)
            .append('rect')
            .attr('width', innerWidth)
            .attr('height', innerHeight);

        // Scales
        const x = d3.scaleTime()
            .domain(d3.extent(parsedData, d => d.parsedDate))
            .range([0, innerWidth]);

        const y = d3.scaleLinear()
            .domain([0, 500])
            .range([innerHeight, 0]);

        const x2 = d3.scaleTime()
            .domain(x.domain())
            .range([0, innerWidth]);

        const y2 = d3.scaleLinear()
            .domain(y.domain())
            .range([height2, 0]);

        // Main focus group
        const focus = svg.append('g')
            .attr('transform', `translate(${margin.left},${margin.top})`);

        // Context overview group (mini brush chart)
        const context = svg.append('g')
            .attr('transform', `translate(${margin2.left},${margin2.top})`);

        // Grid lines
        focus.append('g')
            .attr('class', 'grid')
            .attr('opacity', 0.1)
            .call(d3.axisLeft(y).tickSize(-innerWidth).tickFormat(''));

        // Line generator
        const line = d3.line()
            .x(d => x(d.parsedDate))
            .y(d => y(d.daily_aqi))
            .curve(d3.curveMonotoneX);

        // Mini line generator
        const line2 = d3.line()
            .x(d => x2(d.parsedDate))
            .y(d => y2(d.daily_aqi))
            .curve(d3.curveMonotoneX);

        const focusLine = focus.append('path')
            .datum(primarySeries)
            .attr('clip-path', `url(#${clipId})`)
            .attr('fill', 'none')
            .attr('stroke', '#294A70')
            .attr('stroke-width', 2)
            .attr('d', line);

        // Axes
        const xAxis = d3.axisBottom(x).ticks(6);
        const yAxis = d3.axisLeft(y).ticks(5);
        const xAxis2 = d3.axisBottom(x2).ticks(6);

        const gX = focus.append('g')
            .attr('transform', `translate(0,${innerHeight})`)
            .call(xAxis)
            .attr('font-size', '11px');

        focus.append('g')
            .call(yAxis)
            .attr('font-size', '11px');

        // Y-axis label
        focus.append('text')
            .attr('transform', 'rotate(-90)')
            .attr('y', -32)
            .attr('x', -innerHeight / 2)
            .attr('text-anchor', 'middle')
            .attr('font-size', '10px')
            .attr('fill', '#4b5563')
            .text('Daily AQI');

        // Mini Context Chart
        context.append('path')
            .datum(primarySeries)
            .attr('fill', 'none')
            .attr('stroke', '#294A70')
            .attr('stroke-width', 1)
            .attr('d', line2);

        context.append('g')
            .attr('transform', `translate(0,${height2})`)
            .call(xAxis2)
            .attr('font-size', '9px');

        context.append('text')
            .attr('x', 0)
            .attr('y', -5)
            .attr('font-size', '9px')
            .attr('fill', '#64748b')
            .text('Drag window below to zoom & filter dates:');

        let syncingZoom = false;
        let syncingBrush = false;
        const updateFocus = (domain) => {
            x.domain(domain);
            focusLine.attr('d', line);
            focus.selectAll('circle.data-point').attr('cx', d => x(d.parsedDate));
            crosshair.attr('x1', 0).attr('x2', 0).style('opacity', 0);
            hoverDot.style('opacity', 0);
            tooltip.style('opacity', 0);
            gX.call(xAxis);
        };

        const zoom = d3.zoom()
            .scaleExtent([1, 50])
            .extent([[0, 0], [innerWidth, innerHeight]])
            .translateExtent([[0, 0], [innerWidth, innerHeight]])
            .filter(event => event.type === 'wheel' || event.target.classList?.contains('zoom-overlay'))
            .on('zoom', (event) => {
                const visibleDomain = event.transform.rescaleX(x2).domain();
                updateFocus(visibleDomain);
                if (syncingZoom) return;

                const selection = visibleDomain.map(date => x2(date));
                syncingBrush = true;
                brushGroup.call(brush.move, selection);
                syncingBrush = false;
            });

        const brush = d3.brushX()
            .extent([[0, 0], [innerWidth, height2]])
            .on('brush end', brushed);

        const brushGroup = context.append('g')
            .attr('class', 'brush')
            .call(brush);

        function brushed(event) {
            if (syncingBrush) return;
            const selection = event.selection || x2.range();
            const visibleDomain = selection.map(x2.invert, x2);
            updateFocus(visibleDomain);
            const scale = innerWidth / Math.max(1, selection[1] - selection[0]);
            syncingZoom = true;
            focus.call(zoom.transform, d3.zoomIdentity.translate(-selection[0] * scale, 0).scale(scale));
            syncingZoom = false;
        }

        focus.call(zoom);

        // Interactive hover crosshair & tooltip
        const bisectDate = d3.bisector(d => d.parsedDate).left;

        const crosshair = focus.append('line')
            .attr('stroke', '#F4A022')
            .attr('stroke-width', 1.5)
            .attr('stroke-dasharray', '3 3')
            .attr('y1', 0)
            .attr('y2', innerHeight)
            .attr('clip-path', `url(#${clipId})`)
            .style('opacity', 0);

        const hoverDot = focus.append('circle')
            .attr('r', 5)
            .attr('fill', '#F4A022')
            .attr('stroke', '#ffffff')
            .attr('stroke-width', 2)
            .attr('clip-path', `url(#${clipId})`)
            .style('opacity', 0);

        // Invisible overlay for pointer events
        focus.append('rect')
            .attr('class', 'zoom-overlay')
            .attr('width', innerWidth)
            .attr('height', innerHeight)
            .attr('fill', 'none')
            .attr('pointer-events', 'all')
            .on('mousemove', function (event) {
                const [mouseX] = d3.pointer(event);
                const [pointerX, pointerY] = d3.pointer(event, containerRef.current);
                const x0 = x.invert(mouseX);
                const i = bisectDate(primarySeries, x0, 1);
                const d0 = primarySeries[i - 1];
                const d1 = primarySeries[i];
                if (!d0) return;
                const d = !d1 ? d0 : (x0 - d0.parsedDate > d1.parsedDate - x0 ? d1 : d0);

                const posX = x(d.parsedDate);
                const posY = y(d.daily_aqi);

                crosshair.attr('x1', posX).attr('x2', posX).style('opacity', 1);
                hoverDot.attr('cx', posX).attr('cy', posY).style('opacity', 1);

                const category = getAQICategory(d.daily_aqi);
                tooltip
                    .style('opacity', 1)
                    .html(`
                        <div class="font-bold text-gray-900 border-b pb-1 mb-1 text-xs">
                            ${escapeHtml(d.formattedDate)} (${escapeHtml(d.state)})
                        </div>
                        <div class="flex items-center justify-between gap-4 text-xs">
                            <span class="text-gray-600">Daily AQI:</span>
                            <span style="background:${escapeHtml(category.color)};color:${escapeHtml(category.text)}" class="px-1 font-bold">${escapeHtml(Number(d.daily_aqi).toFixed(2))} (${escapeHtml(category.label)})</span>
                        </div>
                        <div class="text-[11px] text-gray-500 mt-1 flex justify-between">
                            <span>PM2.5: ${escapeHtml(formatTooltipNumber(d.pm25))} µg/m³</span>
                            <span>O3: ${escapeHtml(formatTooltipNumber(d.o3))} ppm</span>
                        </div>
                    `);
                positionTooltip(tooltip, containerRef.current, pointerX, pointerY, 40);
            })
            .on('mouseleave', () => {
                crosshair.style('opacity', 0);
                hoverDot.style('opacity', 0);
                tooltip.style('opacity', 0);
            });

        const initialWindowStart = innerWidth * 0.45;
        brushGroup.call(brush.move, [initialWindowStart, innerWidth]);

        focus.selectAll('circle.data-point')
            .data(parsedData)
            .enter()
            .append('circle')
            .attr('class', 'data-point')
            .attr('cx', d => x(d.parsedDate))
            .attr('cy', d => y(d.daily_aqi))
            .attr('r', d => selectedKey === `${d.date}-${d.state}` ? 5 : 3)
            .attr('fill', '#F4A022')
            .attr('stroke', '#ffffff')
            .attr('stroke-width', 1.5)
            .attr('opacity', d => selectedKey === null || selectedKey === `${d.date}-${d.state}` ? 1 : 0.25)
            .attr('clip-path', `url(#${clipId})`)
            .attr('tabindex', 0)
            .attr('role', 'button')
            .attr('aria-pressed', d => selectedKey === `${d.date}-${d.state}`)
            .attr('aria-label', d => `${d.date}, ${d.state}, AQI ${Number(d.daily_aqi).toFixed(2)}`)
            .on('mousemove focus', function (event, d) {
                const category = getAQICategory(d.daily_aqi);
                showTooltip(
                    tooltip,
                    containerRef.current,
                    event,
                    `<div class="font-bold text-gray-900 text-xs">${escapeHtml(d.formattedDate)} (${escapeHtml(d.state)})</div>
                    <div class="px-1 text-xs font-semibold" style="background:${escapeHtml(category.color)};color:${escapeHtml(category.text)}">Daily AQI: ${escapeHtml(Number(d.daily_aqi).toFixed(2))} (${escapeHtml(category.label)})</div>
                    <div class="text-[11px] text-gray-600">PM2.5: ${escapeHtml(formatTooltipNumber(d.pm25))} µg/m³ · O3: ${escapeHtml(formatTooltipNumber(d.o3))} ppm</div>`,
                    40,
                );
            })
            .on('mouseleave blur', () => tooltip.style('opacity', 0))
            .on('click', function (event, d) {
                event.stopPropagation();
                onSelect(`${d.date}-${d.state}`);
            })
            .on('keydown', function (event, d) {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelect(`${d.date}-${d.state}`);
                }
            });

    }, [data, height, selectedKey, onSelect, chartId, containerWidth]);

    return (
        <div ref={containerRef} className="relative w-full">
            <svg ref={svgRef} className="w-full block" />
            <div
                ref={tooltipRef}
                className="pointer-events-none absolute z-50 max-w-[90%] rounded bg-white p-2.5 text-xs shadow-lg border border-gray-200 transition-opacity duration-150"
                style={{ opacity: 0 }}
            />
        </div>
    );
}


// ==============================================================================
// CHART 2: Pure D3 Grouped Bar Chart (Criteria Pollutants Across Months)
// ==============================================================================

function MonthlyBarChart({ data = [], height = 280, selectedKey, onSelect }) {
    const containerRef = useRef(null);
    const svgRef = useRef(null);
    const tooltipRef = useRef(null);
    const containerWidth = useContainerWidth(containerRef);

    useEffect(() => {
        if (!svgRef.current) return;

        const svg = d3.select(svgRef.current);
        // Wipe stale SVG elements first
        svg.selectAll('*').remove();

        // Early return after wiping canvas if data is empty
        if (!data || data.length === 0) return;

        const width = containerWidth;
        if (width <= 0) return;
        const margin = { top: 25, right: 20, bottom: 40, left: 45 };
        const innerWidth = width - margin.left - margin.right;
        const innerHeight = height - margin.top - margin.bottom;

        svg.attr('viewBox', `0 0 ${width} ${height}`)
           .attr('width', '100%')
           .attr('height', height);

        const tooltip = d3.select(tooltipRef.current);

        const subgroups = ['avg_aqi', 'max_aqi'];
        const subgroupLabels = { avg_aqi: 'Average AQI', max_aqi: 'Peak AQI' };
        const color = d3.scaleOrdinal()
            .domain(subgroups)
            .range(['#294A70', '#F4A022']);

        const x0 = d3.scaleBand()
            .domain(data.map(d => d.month_name))
            .range([0, innerWidth])
            .paddingInner(0.2);

        const x1 = d3.scaleBand()
            .domain(subgroups)
            .range([0, x0.bandwidth()])
            .padding(0.08);

        const maxY = d3.max(data, d => Math.max(d.avg_aqi || 0, d.max_aqi || 0)) * 1.2 || 50;
        const y = d3.scaleLinear()
            .domain([0, maxY])
            .range([innerHeight, 0])
            .nice();

        const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

        // Y grid lines
        g.append('g')
            .attr('opacity', 0.1)
            .call(d3.axisLeft(y).tickSize(-innerWidth).tickFormat(''));

        // X axis
        g.append('g')
            .attr('transform', `translate(0,${innerHeight})`)
            .call(d3.axisBottom(x0))
            .attr('font-size', '11px');

        // Y axis
        g.append('g')
            .call(d3.axisLeft(y).ticks(5))
            .attr('font-size', '11px');

        // Grouped bars
        const monthGroup = g.selectAll('g.month')
            .data(data)
            .enter()
            .append('g')
            .attr('class', 'month')
            .attr('transform', d => `translate(${x0(d.month_name)},0)`);

        monthGroup.selectAll('rect')
            .data(d => subgroups.map(key => ({
                key,
                value: d[key] ?? 0,
                month: d.month_name,
                month_num: d.month_num,
                avg_aqi: d.avg_aqi,
            })))
            .enter()
            .append('rect')
            .attr('x', d => x1(d.key))
            .attr('y', innerHeight)
            .attr('width', x1.bandwidth())
            .attr('height', 0)
            .attr('fill', d => color(d.key))
            .attr('opacity', d => selectedKey === null || selectedKey === String(d.month_num) ? 1 : 0.25)
            .attr('rx', 2)
            .attr('tabindex', 0)
            .attr('role', 'button')
            .attr('aria-pressed', d => selectedKey === String(d.month_num))
            .attr('aria-label', d => `${d.month}, ${subgroupLabels[d.key]}: ${d.value}; monthly average AQI ${d.avg_aqi}`)
            .on('mousemove focus', function (event, d) {
                d3.select(this).attr('opacity', 1);
                showTooltip(tooltip, containerRef.current, event, `
                        <div class="font-bold text-xs text-gray-900">${escapeHtml(d.month)} — ${escapeHtml(subgroupLabels[d.key])}</div>
                        <div class="text-xs text-gray-700 mt-1">${escapeHtml(subgroupLabels[d.key])}: <span class="font-semibold">${escapeHtml(d.value)}</span></div>
                        <div class="text-[11px] text-gray-500">Overall Month AQI: ${escapeHtml(d.avg_aqi)}</div>
                    `, 35);
            })
            .on('mouseleave blur', function (event, d) {
                d3.select(this).attr('opacity', selectedKey === null || selectedKey === String(d.month_num) ? 1 : 0.25);
                tooltip.style('opacity', 0);
            })
            .on('click', function (event, d) {
                event.stopPropagation();
                onSelect(String(d.month_num));
            })
            .on('keydown', function (event, d) {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelect(String(d.month_num));
                }
            });
        monthGroup.selectAll('rect')
            .transition()
            .duration(600)
            .delay((_, i) => i * 30)
            .attr('y', d => y(d.value))
            .attr('height', d => Math.max(0, innerHeight - y(d.value)));

        // Legend at top right
        const legend = svg.append('g')
            .attr('transform', `translate(${width - 240}, 5)`);

        subgroups.forEach((key, idx) => {
            const lg = legend.append('g').attr('transform', `translate(${idx * 105}, 0)`);
            lg.append('rect').attr('width', 9).attr('height', 9).attr('fill', color(key)).attr('rx', 1);
            lg.append('text').attr('x', 13).attr('y', 8).attr('font-size', '9px').attr('fill', '#4b5563').text(subgroupLabels[key]);
        });

    }, [data, height, selectedKey, onSelect, containerWidth]);

    return (
        <div ref={containerRef} className="relative w-full">
            <svg ref={svgRef} className="w-full block" />
            <div
                ref={tooltipRef}
                className="pointer-events-none absolute z-50 max-w-[90%] rounded bg-white p-2.5 text-xs shadow-lg border border-gray-200 transition-opacity"
                style={{ opacity: 0 }}
            />
        </div>
    );
}


// ==============================================================================
// CHART 3: Pure D3 Multi-Modal Risk Matrix (CDC Survey Scatter Plot)
// ==============================================================================

function RiskMatrixScatter({ data = [], userPoint = null, height = 340, selectedKey, onSelect }) {
    const containerRef = useRef(null);
    const svgRef = useRef(null);
    const tooltipRef = useRef(null);
    const chartId = useId().replace(/:/g, '');
    const containerWidth = useContainerWidth(containerRef);

    useEffect(() => {
        if (!svgRef.current) return;

        const svg = d3.select(svgRef.current);
        // Wipe stale SVG elements first
        svg.selectAll('*').remove();

        // Early return after wiping canvas if data is empty
        if (!data || data.length === 0) return;

        const width = containerWidth;
        if (width <= 0) return;
        const margin = { top: 25, right: 30, bottom: 45, left: 50 };
        const innerWidth = width - margin.left - margin.right;
        const innerHeight = height - margin.top - margin.bottom;

        svg.attr('viewBox', `0 0 ${width} ${height}`)
           .attr('width', '100%')
           .attr('height', height);

        const tooltip = d3.select(tooltipRef.current);

        // Scales
        const x = d3.scaleLinear().domain([0, 1.0]).range([0, innerWidth]);
        const y = d3.scaleLinear().domain([0, 500]).range([innerHeight, 0]);

        const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);
        const clipId = `clip-scatter-${chartId}`;
        svg.append('defs').append('clipPath')
            .attr('id', clipId)
            .append('rect')
            .attr('width', innerWidth)
            .attr('height', innerHeight);
        const plot = g.append('g').attr('clip-path', `url(#${clipId})`);

        // Exposure Zone Background Quadrants
        const xSplit = x(0.35);
        const ySplit = y(100);

        // Quadrant 0: Green (Low Vulnerability, Low AQI)
        plot.append('rect').attr('class', 'quadrant green').attr('x', 0).attr('y', ySplit).attr('width', xSplit).attr('height', innerHeight - ySplit).attr('fill', '#22c55e').attr('opacity', 0.07);
        // Quadrant 1: Yellow (Low Vulnerability, High AQI)
        plot.append('rect').attr('class', 'quadrant yellow').attr('x', 0).attr('y', 0).attr('width', xSplit).attr('height', ySplit).attr('fill', '#eab308').attr('opacity', 0.07);
        // Quadrant 2: Orange (High Vulnerability, Low AQI)
        plot.append('rect').attr('class', 'quadrant orange').attr('x', xSplit).attr('y', ySplit).attr('width', innerWidth - xSplit).attr('height', innerHeight - ySplit).attr('fill', '#f97316').attr('opacity', 0.08);
        // Quadrant 3: Red (High Vulnerability, High AQI)
        plot.append('rect').attr('class', 'quadrant red').attr('x', xSplit).attr('y', 0).attr('width', innerWidth - xSplit).attr('height', ySplit).attr('fill', '#ef4444').attr('opacity', 0.10);

        // Quadrant dividing cross-lines
        plot.append('line').attr('class', 'x-split').attr('x1', xSplit).attr('x2', xSplit).attr('y1', 0).attr('y2', innerHeight).attr('stroke', '#cbd5e1').attr('stroke-dasharray', '4 4');
        plot.append('line').attr('class', 'y-split').attr('x1', 0).attr('x2', innerWidth).attr('y1', ySplit).attr('y2', ySplit).attr('stroke', '#cbd5e1').attr('stroke-dasharray', '4 4');

        // Quadrant labels
        g.append('text').attr('x', 10).attr('y', innerHeight - 10).attr('font-size', '9px').attr('fill', '#15803d').attr('font-weight', 'bold').text('GREEN ZONE (Baseline)');
        g.append('text').attr('x', 10).attr('y', 15).attr('font-size', '9px').attr('fill', '#b45309').attr('font-weight', 'bold').text('YELLOW ZONE (Env Warning)');
        g.append('text').attr('x', innerWidth - 10).attr('y', innerHeight - 10).attr('text-anchor', 'end').attr('font-size', '9px').attr('fill', '#c2410c').attr('font-weight', 'bold').text('ORANGE ZONE (Personal Sensitivity)');
        g.append('text').attr('x', innerWidth - 10).attr('y', 15).attr('text-anchor', 'end').attr('font-size', '9px').attr('fill', '#b91c1c').attr('font-weight', 'bold').text('RED ZONE (Severe Danger)');

        // Axes
        const xAxisGroup = g.append('g').attr('transform', `translate(0,${innerHeight})`).call(d3.axisBottom(x).ticks(5)).attr('font-size', '10px');
        const yAxisGroup = g.append('g').call(d3.axisLeft(y).ticks(5)).attr('font-size', '10px');

        // Axis labels
        g.append('text').attr('x', innerWidth / 2).attr('y', innerHeight + 35).attr('text-anchor', 'middle').attr('font-size', '11px').attr('fill', '#374151').text('Calibrated Clinical Vulnerability (p_hat)');
        g.append('text').attr('transform', 'rotate(-90)').attr('x', -innerHeight / 2).attr('y', -35).attr('text-anchor', 'middle').attr('font-size', '11px').attr('fill', '#374151').text('Predicted Daily AQI Exposure');

        // Color mapper for clusters
        plot.append('rect')
            .attr('class', 'zoom-surface')
            .attr('width', innerWidth)
            .attr('height', innerHeight)
            .attr('fill', 'transparent')
            .attr('pointer-events', 'all');

        // Scatter dots
        plot.selectAll('circle.population')
            .data(data)
            .enter()
            .append('circle')
            .attr('class', 'population')
            .attr('cx', d => x(d.p_hat))
            .attr('cy', d => y(d.simulated_aqi))
            .attr('r', d => selectedKey === String(d.id) ? 6 : 3.5)
            .attr('fill', d => getAQICategory(d.simulated_aqi).color)
            .attr('opacity', d => selectedKey === null || selectedKey === String(d.id) ? 0.65 : 0.25)
            .attr('tabindex', 0)
            .attr('role', 'button')
            .attr('aria-pressed', d => selectedKey === String(d.id))
            .attr('aria-label', d => `${d.zone_name}, age ${d.age}, vulnerability ${d.p_hat}, AQI ${d.simulated_aqi}`)
            .on('mousemove focus', function (event, d) {
                d3.select(this).attr('r', 6).attr('opacity', 1);
                const cat = getAQICategory(d.simulated_aqi);
                showTooltip(tooltip, containerRef.current, event, `
                        <div class="px-1 font-bold text-xs" style="background:${escapeHtml(cat.color)};color:${escapeHtml(cat.text)}">${escapeHtml(cat.label)} · ${escapeHtml(d.zone_name)}</div>
                        <div class="text-xs text-gray-600">Age: ${escapeHtml(d.age)} · Asthma: ${d.has_asthma ? 'Yes' : 'No'} · Smoker: ${d.is_smoker ? 'Yes' : 'No'}</div>
                        <div class="text-xs font-mono mt-1 text-brand-header">p_hat: ${escapeHtml(d.p_hat)} | AQI: ${escapeHtml(d.simulated_aqi)}</div>
                    `, 35);
            })
            .on('mouseleave blur', function (event, d) {
                d3.select(this)
                    .attr('r', selectedKey === String(d.id) ? 6 : 3.5)
                    .attr('opacity', selectedKey === null || selectedKey === String(d.id) ? 0.65 : 0.25);
                tooltip.style('opacity', 0);
            })
            .on('click', function (event, d) {
                event.stopPropagation();
                onSelect(String(d.id));
            })
            .on('keydown', function (event, d) {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelect(String(d.id));
                }
            });

        // Current Active User Pulsing Marker
        if (Number.isFinite(userPoint?.p_hat) && Number.isFinite(userPoint?.aqi)) {
            const userX = x(userPoint.p_hat);
            const userY = y(userPoint.aqi);

            // Pulsing ripple ring
            const pulse = plot.append('circle')
                .datum(userPoint)
                .attr('class', 'user-position user-pulse')
                .attr('cx', userX)
                .attr('cy', userY)
                .attr('r', 8)
                .attr('fill', 'none')
                .attr('stroke', getAQICategory(userPoint.aqi).color)
                .attr('stroke-width', 2);

            function repeatPulse() {
                pulse
                    .attr('r', 8)
                    .attr('opacity', 1)
                    .transition()
                    .duration(1500)
                    .attr('r', 22)
                    .attr('opacity', 0)
                    .on('end', repeatPulse);
            }
            repeatPulse();

            // Center marker
            plot.append('circle')
                .datum(userPoint)
                .attr('class', 'user-position user-marker')
                .attr('cx', userX)
                .attr('cy', userY)
                .attr('r', 7)
                .attr('fill', getAQICategory(userPoint.aqi).color)
                .attr('stroke', '#ffffff')
                .attr('stroke-width', 2.5);

            // Floating badge label
            const labelGroup = plot.append('g').datum(userPoint).attr('class', 'user-position user-label').attr('transform', `translate(${userX},${userY - 14})`);
            labelGroup.append('rect')
                .attr('x', -45)
                .attr('y', -16)
                .attr('width', 90)
                .attr('height', 16)
                .attr('fill', '#1e293b')
                .attr('rx', 3);
            labelGroup.append('text')
                .attr('text-anchor', 'middle')
                .attr('y', -4)
                .attr('fill', '#ffffff')
                .attr('font-size', '9px')
                .attr('font-weight', 'bold')
                .text('★ YOUR POSITION');
        }

        const zoom = d3.zoom()
            .scaleExtent([1, 20])
            .extent([[0, 0], [innerWidth, innerHeight]])
            .translateExtent([[0, 0], [innerWidth, innerHeight]])
            .filter(event => event.type === 'wheel' || event.target.classList?.contains('zoom-surface'))
            .on('zoom', (event) => {
                const zoomedX = event.transform.rescaleX(x);
                const zoomedY = event.transform.rescaleY(y);
                xAxisGroup.call(d3.axisBottom(zoomedX).ticks(5));
                yAxisGroup.call(d3.axisLeft(zoomedY).ticks(5));

                const zoomedXSplit = Math.max(0, Math.min(innerWidth, zoomedX(0.35)));
                const zoomedYSplit = Math.max(0, Math.min(innerHeight, zoomedY(100)));
                plot.select('.quadrant.green')
                    .attr('x', 0).attr('y', zoomedYSplit)
                    .attr('width', zoomedXSplit).attr('height', innerHeight - zoomedYSplit);
                plot.select('.quadrant.yellow')
                    .attr('x', 0).attr('y', 0)
                    .attr('width', zoomedXSplit).attr('height', zoomedYSplit);
                plot.select('.quadrant.orange')
                    .attr('x', zoomedXSplit).attr('y', zoomedYSplit)
                    .attr('width', innerWidth - zoomedXSplit).attr('height', innerHeight - zoomedYSplit);
                plot.select('.quadrant.red')
                    .attr('x', zoomedXSplit).attr('y', 0)
                    .attr('width', innerWidth - zoomedXSplit).attr('height', zoomedYSplit);
                plot.select('.x-split').attr('x1', zoomedXSplit).attr('x2', zoomedXSplit);
                plot.select('.y-split').attr('y1', zoomedYSplit).attr('y2', zoomedYSplit);
                plot.selectAll('circle.population')
                    .attr('cx', d => zoomedX(d.p_hat))
                    .attr('cy', d => zoomedY(d.simulated_aqi));
                plot.selectAll('.user-position')
                    .attr('cx', d => zoomedX(d.p_hat))
                    .attr('cy', d => zoomedY(d.aqi))
                    .filter('.user-label')
                    .attr('transform', d => `translate(${zoomedX(d.p_hat)},${zoomedY(d.aqi) - 14})`);
            });
        g.call(zoom);

        return () => {
            svg.selectAll('*').interrupt();
        };

    }, [data, userPoint, height, selectedKey, onSelect, containerWidth]);

    return (
        <div ref={containerRef} className="relative w-full">
            <svg ref={svgRef} className="w-full block" />
            <div
                ref={tooltipRef}
                className="pointer-events-none absolute z-50 max-w-[90%] rounded bg-white p-2.5 text-xs shadow-lg border border-gray-200 transition-opacity"
                style={{ opacity: 0 }}
            />
        </div>
    );
}


// ==============================================================================
// CHART 4: Pure D3 Dual Radial Gauge & WHO AQHI Donut Chart
// ==============================================================================

function RadialGauge({ aqi = 75, whoScore = 3, maxAQI = 500, size = 260, selectedKey, onSelect }) {
    const svgRef = useRef(null);
    const containerRef = useRef(null);
    const tooltipRef = useRef(null);
    const containerWidth = useContainerWidth(containerRef);

    useEffect(() => {
        if (!svgRef.current) return;

        const svg = d3.select(svgRef.current);
        // Wipe stale SVG elements first
        svg.selectAll('*').remove();
        if (containerWidth <= 0) return;
        const tooltip = d3.select(tooltipRef.current);
        const responsiveSize = Math.min(size, containerWidth);

        svg.attr('viewBox', `0 0 ${responsiveSize} ${responsiveSize * 0.75}`)
           .attr('width', '100%')
           .attr('height', responsiveSize * 0.75);

        const cx = responsiveSize / 2;
        const cy = responsiveSize * 0.65;
        const radius = responsiveSize * 0.42;

        const g = svg.append('g').attr('transform', `translate(${cx},${cy})`);

        // Background semi-circle track
        const arcBg = d3.arc()
            .innerRadius(radius - 18)
            .outerRadius(radius)
            .startAngle(-Math.PI / 2)
            .endAngle(Math.PI / 2)
            .cornerRadius(4);

        g.append('path')
            .attr('d', arcBg)
            .attr('fill', '#e2e8f0');

        // Dynamic colored fill arc
        const safeAqi = Math.max(0, Math.min(maxAQI, aqi));
        const angleScale = d3.scaleLinear()
            .domain([0, maxAQI])
            .range([-Math.PI / 2, Math.PI / 2]);

        const targetAngle = angleScale(safeAqi);

        // Determine gauge color according to EPA levels
        const gaugeCategory = getAQICategory(safeAqi);
        const gaugeColor = gaugeCategory.color;

        const arcFill = d3.arc()
            .innerRadius(radius - 18)
            .outerRadius(radius)
            .startAngle(-Math.PI / 2)
            .cornerRadius(4);

        const foreground = g.append('path')
            .datum({ endAngle: -Math.PI / 2 })
            .attr('fill', gaugeColor)
            .attr('d', arcFill)
            .attr('stroke', selectedKey === String(Math.round(safeAqi)) ? '#F4A022' : null)
            .attr('stroke-width', selectedKey === String(Math.round(safeAqi)) ? 4 : null)
            .attr('tabindex', 0)
            .attr('role', 'button')
            .attr('aria-pressed', selectedKey === String(Math.round(safeAqi)))
            .attr('aria-label', `AQI ${Math.round(safeAqi)}, WHO AQHI ${whoScore} out of 10`)
            .on('mousemove focus', (event) => {
                showTooltip(
                    tooltip,
                    containerRef.current,
                    event,
                    `                    <div class="px-1 font-semibold" style="background:${escapeHtml(gaugeCategory.color)};color:${escapeHtml(gaugeCategory.text)}">${escapeHtml(gaugeCategory.label)} · AQI ${escapeHtml(Math.round(safeAqi))}</div>
                    <div class="text-xs text-gray-700">WHO AQHI: ${escapeHtml(whoScore)} / 10</div>`,
                );
            })
            .on('mouseleave blur', () => tooltip.style('opacity', 0))
            .on('click', () => onSelect(String(Math.round(safeAqi))))
            .on('keydown', (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelect(String(Math.round(safeAqi)));
                }
            });

        foreground.transition()
            .duration(900)
            .attrTween('d', function (d) {
                const interpolate = d3.interpolate(d.endAngle, targetAngle);
                return function (t) {
                    d.endAngle = interpolate(t);
                    return arcFill(d);
                };
            });

        // Center AQI Value
        g.append('text')
            .attr('text-anchor', 'middle')
            .attr('y', -16)
            .attr('font-size', '34px')
            .attr('font-weight', 'bold')
            .attr('fill', '#1e293b')
            .text(Math.round(safeAqi));

        g.append('text')
            .attr('text-anchor', 'middle')
            .attr('y', 4)
            .attr('font-size', '11px')
            .attr('font-weight', '600')
            .attr('fill', '#64748b')
            .text('COMPOSITE AQI');

        // WHO AQHI Badge Indicator
        const whoBadge = g.append('g').attr('transform', 'translate(0, 24)');
        whoBadge.append('rect')
            .attr('x', -60)
            .attr('y', -10)
            .attr('width', 120)
            .attr('height', 18)
            .attr('fill', '#f1f5f9')
            .attr('stroke', '#cbd5e1')
            .attr('rx', 9);

        whoBadge.append('text')
            .attr('text-anchor', 'middle')
            .attr('y', 3)
            .attr('font-size', '10px')
            .attr('font-weight', 'bold')
            .attr('fill', '#334155')
            .text(`WHO AQHI: ${whoScore} / 10`);

    }, [aqi, whoScore, maxAQI, size, selectedKey, onSelect, containerWidth]);

    return (
        <div ref={containerRef} className="relative flex flex-col items-center justify-center">
            <svg ref={svgRef} className="block" />
            <div
                ref={tooltipRef}
                className="pointer-events-none absolute z-50 max-w-[90%] rounded border border-gray-200 bg-white p-2.5 text-xs shadow-lg"
                style={{ opacity: 0 }}
            />
        </div>
    );
}


// ==============================================================================
// CHART 5: Pure D3 Hourly Diurnal Line Chart (Page 1 & Page 3 wireframe slots)
// ==============================================================================

function HourlyLineChart({ data = [], height = 200, domain = [0, 500], selectedKey, onSelect }) {
    const containerRef = useRef(null);
    const svgRef = useRef(null);
    const tooltipRef = useRef(null);
    const chartId = useId().replace(/:/g, '');
    const containerWidth = useContainerWidth(containerRef);

    useEffect(() => {
        if (!svgRef.current) return;

        const svg = d3.select(svgRef.current);
        // Wipe stale SVG elements first
        svg.selectAll('*').remove();

        // Early return after wiping canvas if data is empty
        if (!data || data.length === 0) return;

        const width = containerWidth;
        if (width <= 0) return;
        const margin = { top: 12, right: 20, bottom: 25, left: 35 };
        const innerWidth = width - margin.left - margin.right;
        const innerHeight = height - margin.top - margin.bottom;

        svg.attr('viewBox', `0 0 ${width} ${height}`)
           .attr('width', '100%')
           .attr('height', height);

        const tooltip = d3.select(tooltipRef.current);

        const x = d3.scalePoint()
            .domain(data.map(d => d.time))
            .range([0, innerWidth])
            .padding(0.2);

        const y = d3.scaleLinear()
            .domain(domain)
            .range([innerHeight, 0])
            .nice();

        const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

        const gradientId = `hourly-aqi-gradient-${chartId}`;
        const domainSpan = domain[1] - domain[0];
        const gradient = svg.append('defs')
            .append('linearGradient')
            .attr('id', gradientId)
            .attr('gradientUnits', 'userSpaceOnUse')
            .attr('x1', 0)
            .attr('y1', 0)
            .attr('x2', 0)
            .attr('y2', innerHeight);
        EPA_AQI_CATEGORIES.slice().reverse().forEach(category => {
            const stopOffset = value => `${Math.max(0, Math.min(100, ((domain[1] - value) / domainSpan) * 100))}%`;
            gradient.append('stop').attr('offset', stopOffset(category.max)).attr('stop-color', category.bg);
            gradient.append('stop').attr('offset', stopOffset(category.min)).attr('stop-color', category.bg);
        });

        // Grid lines
        g.append('g')
            .attr('opacity', 0.12)
            .call(d3.axisLeft(y).tickSize(-innerWidth).tickFormat(''));

        // Reference line at y=50 (Moderate)
        if (y(50) >= 0 && y(50) <= innerHeight) {
            g.append('line')
                .attr('x1', 0).attr('x2', innerWidth)
                .attr('y1', y(50)).attr('y2', y(50))
                .attr('stroke', EPA_AQI_CATEGORIES[1].bg)
                .attr('stroke-dasharray', '4 3')
                .attr('stroke-width', 1.5);
            g.append('text')
                .attr('x', innerWidth - 4).attr('y', y(50) - 3)
                .attr('text-anchor', 'end')
                .attr('font-size', '9px')
                .attr('fill', '#92400e')
                .text('50 — Good / Moderate');
        }

        // Reference line at y=100 (Unhealthy)
        if (y(100) >= 0 && y(100) <= innerHeight) {
            g.append('line')
                .attr('x1', 0).attr('x2', innerWidth)
                .attr('y1', y(100)).attr('y2', y(100))
                .attr('stroke', EPA_AQI_CATEGORIES[2].bg)
                .attr('stroke-dasharray', '4 3')
                .attr('stroke-width', 1.5);
            g.append('text')
                .attr('x', innerWidth - 4).attr('y', y(100) - 3)
                .attr('text-anchor', 'end')
                .attr('font-size', '9px')
                .attr('fill', '#c2410c')
                .text('100 — Moderate / USG');
        }

        // Line generator
        const line = d3.line()
            .x(d => x(d.time))
            .y(d => y(d.aqi))
            .curve(d3.curveMonotoneX);

        g.append('path')
            .datum(data)
            .attr('fill', 'none')
            .attr('stroke', `url(#${gradientId})`)
            .attr('stroke-width', 2)
            .attr('d', line);

        // Axes
        const tickFilter = (_, i) => i % 3 === 0;
        const tickValues = data.map(d => d.time).filter(tickFilter);

        g.append('g')
            .attr('transform', `translate(0,${innerHeight})`)
            .call(d3.axisBottom(x).tickValues(tickValues))
            .attr('font-size', '10px')
            .attr('color', '#6b7280');

        g.append('g')
            .call(d3.axisLeft(y).ticks(5))
            .attr('font-size', '10px')
            .attr('color', '#6b7280');

        // Interactive hover dot & overlay
        const hoverDot = g.append('circle')
            .attr('r', 5)
            .attr('fill', '#F4A022')
            .attr('stroke', '#ffffff')
            .attr('stroke-width', 2)
            .style('opacity', 0);

        const overlay = g.append('rect')
            .attr('width', innerWidth)
            .attr('height', innerHeight)
            .attr('fill', 'none')
            .attr('pointer-events', 'all');

        overlay.on('mousemove', function (event) {
            const [mouseX] = d3.pointer(event);
            const [pointerX, pointerY] = d3.pointer(event, containerRef.current);
            const times = data.map(d => d.time);
            let closestIdx = 0;
            let minDiff = Infinity;
            times.forEach((t, i) => {
                const diff = Math.abs(x(t) - mouseX);
                if (diff < minDiff) {
                    minDiff = diff;
                    closestIdx = i;
                }
            });
            const d = data[closestIdx];
            if (!d) return;

            const posX = x(d.time);
            const posY = y(d.aqi);

            hoverDot.attr('cx', posX).attr('cy', posY).style('opacity', 1);

            tooltip
                .style('opacity', 1)
                .html(`
                    <div class="font-mono text-brand-header text-[11px] mb-0.5">${escapeHtml(d.time)}</div>
                    <div class="font-semibold text-brand-header text-xs">AQI: ${escapeHtml(d.aqi)}</div>
                `);
            positionTooltip(tooltip, containerRef.current, pointerX, pointerY, 30);
        }).on('click', function (event) {
            const [mouseX] = d3.pointer(event);
            const nearestTime = data.reduce((nearest, item) =>
                Math.abs(x(item.time) - mouseX) < Math.abs(x(nearest.time) - mouseX) ? item : nearest,
            data[0]);
            onSelect(nearestTime.time);
        }).on('mouseleave', () => {
            hoverDot.style('opacity', 0);
            tooltip.style('opacity', 0);
        });

        g.selectAll('circle.data-point')
            .data(data)
            .enter()
            .append('circle')
            .attr('class', 'data-point')
            .attr('cx', d => x(d.time))
            .attr('cy', d => y(d.aqi))
            .attr('r', d => selectedKey === d.time ? 6 : 3.5)
            .attr('fill', d => getAQICategory(d.aqi).color)
            .attr('opacity', d => selectedKey === null || selectedKey === d.time ? 1 : 0.25)
            .attr('tabindex', 0)
            .attr('role', 'button')
            .attr('aria-pressed', d => selectedKey === d.time)
            .attr('aria-label', d => `${d.time}, AQI ${d.aqi}`)
            .on('mousemove focus', (event, d) => {
                hoverDot.attr('cx', x(d.time)).attr('cy', y(d.aqi)).style('opacity', 1);
                showTooltip(
                    tooltip,
                    containerRef.current,
                    event,
                    `<div class="font-mono text-brand-header text-[11px]">${escapeHtml(d.time)}</div>
                    <div class="font-semibold text-brand-header text-xs">AQI: ${escapeHtml(d.aqi)}</div>`,
                    30,
                );
            })
            .on('mouseleave blur', () => {
                hoverDot.style('opacity', 0);
                tooltip.style('opacity', 0);
            })
            .on('click', function (event, d) {
                event.stopPropagation();
                onSelect(d.time);
            })
            .on('keydown', function (event, d) {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelect(d.time);
                }
            });

    }, [data, height, domain, selectedKey, onSelect, containerWidth]);

    return (
        <div ref={containerRef} className="relative w-full">
            <svg ref={svgRef} className="w-full block" />
            <div
                ref={tooltipRef}
                className="pointer-events-none absolute z-50 max-w-[90%] rounded bg-white px-3 py-1.5 text-xs shadow-md border border-brand-header/30 transition-opacity"
                style={{ opacity: 0 }}
            />
        </div>
    );
}

const column = (key, label = key.replaceAll('_', ' '), options = {}) => ({ key, label, ...options });

export function D3PollutantRadarChart({ data = EMPTY_ARRAY, height = 320 }) {
    const chartData = useMemo(
        () =>
            Array.isArray(data)
                ? data.filter(item =>
                    item.aqi !== null &&
                    item.aqi !== undefined &&
                    item.aqi !== '' &&
                    Number.isFinite(Number(item.aqi)) &&
                    Number(item.aqi) >= 0)
                : EMPTY_ARRAY,
        [data],
    );
    const containerRef = useRef(null);
    const svgRef = useRef(null);
    const tooltipRef = useRef(null);
    const containerWidth = useContainerWidth(containerRef);
    const primaryPollutant = useMemo(
        () =>
            chartData.reduce(
                (primary, item) => (!primary || Number(item.aqi) > Number(primary.aqi) ? item : primary),
                null,
            ),
        [chartData],
    );

    useEffect(() => {
        if (!svgRef.current) return;
        const svg = d3.select(svgRef.current);
        svg.selectAll('*').remove();

        const width = containerWidth;
        if (width <= 0 || chartData.length === 0) return;

        const maxScore = d3.max(chartData, item => Number(item.aqi)) || 0;
        const maxDomain = Math.max(60, maxScore * 1.25);
        const radius = Math.max(10, Math.min(width / 2 - 38, height / 2 - 36));
        const radialScale = d3.scaleLinear().domain([0, maxDomain]).range([0, radius]);
        const centerX = width / 2;
        const centerY = height / 2 + 12;
        const radarData = chartData.map((item, index) => ({
            ...item,
            aqi: Number(item.aqi),
            angle: (index * 2 * Math.PI) / chartData.length,
            isPrimary: item.label === primaryPollutant?.label,
        }));
        const radarLine = d3.lineRadial()
            .angle(item => item.angle)
            .radius(item => radialScale(item.aqi))
            .curve(d3.curveLinearClosed);
        const tooltip = d3.select(tooltipRef.current);

        svg.attr('viewBox', `0 0 ${width} ${height}`)
            .attr('width', width)
            .attr('height', height)
            .attr('role', 'group')
            .attr('aria-roledescription', 'polar radar chart')
            .attr(
                'aria-label',
                `Radar chart of pollutant AQI sub-indices. Main Driver: ${primaryPollutant?.label || 'none'}.`,
            );

        const group = svg.append('g').attr('transform', `translate(${centerX},${centerY})`);
        const ringValues = [...new Set([15, 30, 45, 50, 60, maxDomain]
            .filter(value => value <= maxDomain)
            .map(value => Number(value.toFixed(1))))].sort((a, b) => a - b);

        group.selectAll('circle.grid-ring')
            .data(ringValues)
            .join('circle')
            .attr('class', 'grid-ring')
            .attr('r', value => radialScale(value))
            .attr('fill', 'none')
            .attr('stroke', value => value === 50 ? '#F4A022' : '#d1d5db')
            .attr('stroke-width', value => value === 50 ? 1.5 : 1)
            .attr('stroke-dasharray', value => value === 50 ? '4 3' : null);

        group.selectAll('text.ring-label')
            .data(ringValues)
            .join('text')
            .attr('class', 'ring-label')
            .attr('x', 0)
            .attr('dx', 6)
            .attr('y', value => -radialScale(value) - 2)
            .attr('font-size', '9px')
            .attr('fill', value => value === 50 ? '#9a5b00' : '#6b7280')
            .text(value => value === 50 ? '50 Good' : value);

        const spokes = radarData.map(item => ({
            ...item,
            x: Math.sin(item.angle) * radius,
            y: -Math.cos(item.angle) * radius,
        }));
        group.selectAll('line.spoke')
            .data(spokes)
            .join('line')
            .attr('class', 'spoke')
            .attr('x1', 0)
            .attr('y1', 0)
            .attr('x2', item => item.x)
            .attr('y2', item => item.y)
            .attr('stroke', '#9ca3af')
            .attr('stroke-width', 1);

        group.append('path')
            .datum(radarData)
            .attr('d', radarLine)
            .attr('fill', 'rgba(30, 58, 138, 0.12)')
            .attr('stroke', '#294A70')
            .attr('stroke-width', 2);

        group.append('text')
            .attr('x', 4)
            .attr('y', 12)
            .attr('font-size', '8px')
            .attr('fill', '#6b7280')
            .text('0');

        const showPollutantTooltip = (event, item) => {
            const fullName = POLLUTANT_FULL_NAMES[item.label] || item.label;
            showTooltip(
                tooltip,
                containerRef.current,
                event,
                `<div class="font-semibold text-brand-header">${escapeHtml(item.label)} — ${escapeHtml(fullName)}${item.isPrimary ? ' · Main Driver' : ''}</div>
                <div>Seasonal mean concentration: ${escapeHtml(Number(item.concentration).toFixed(2))} ${escapeHtml(formatPollutantUnit(item.unit))}</div>
                <div>Calculated AQI sub-index: ${escapeHtml(Number(item.aqi).toFixed(2))} (${escapeHtml(getAQICategory(item.aqi).label)})</div>`,
                28,
            );
        };

        group.selectAll('circle.vertex-hit')
            .data(radarData)
            .join('circle')
            .attr('class', 'vertex-hit')
            .attr('cx', item => Math.sin(item.angle) * radialScale(item.aqi))
            .attr('cy', item => -Math.cos(item.angle) * radialScale(item.aqi))
            .attr('r', 14)
            .attr('fill', 'transparent')
            .attr('pointer-events', 'all')
            .attr('tabindex', 0)
            .attr('role', 'graphics-symbol')
            .attr('aria-label', item =>
                `${item.label} — ${POLLUTANT_FULL_NAMES[item.label] || item.label}${item.isPrimary ? ', Main Driver' : ''}. Seasonal mean concentration ${Number(item.concentration).toFixed(2)} ${formatPollutantUnit(item.unit)}. AQI sub-index ${Number(item.aqi).toFixed(2)} (${getAQICategory(item.aqi).label}).`,
            )
            .on('mousemove focus click touchstart', showPollutantTooltip)
            .on('mouseleave blur', () => tooltip.style('opacity', 0));

        group.selectAll('circle.vertex')
            .data(radarData)
            .join('circle')
            .attr('class', 'vertex')
            .attr('cx', item => Math.sin(item.angle) * radialScale(item.aqi))
            .attr('cy', item => -Math.cos(item.angle) * radialScale(item.aqi))
            .attr('r', item => item.isPrimary ? 6 : 4)
            .attr('fill', item => item.isPrimary ? '#F4A022' : '#294A70')
            .attr('stroke', '#ffffff')
            .attr('stroke-width', 1.5)
            .attr('pointer-events', 'none');

        group.selectAll('text.axis-label')
            .data(spokes)
            .join('text')
            .attr('class', 'axis-label')
            .attr('x', item => Math.sin(item.angle) * (radius + (item.angle === 0 ? 40 : 12)))
            .attr('y', item => -Math.cos(item.angle) * (radius + (item.angle === 0 ? 40 : 12)))
            .attr('text-anchor', item => {
                const x = Math.sin(item.angle);
                return x > 0.15 ? 'start' : x < -0.15 ? 'end' : 'middle';
            })
            .attr('dominant-baseline', 'middle')
            .attr('font-size', '11px')
            .attr('font-weight', item => item.isPrimary ? 700 : 500)
            .attr('fill', item => item.isPrimary ? '#9a5b00' : '#294A70')
            .attr('pointer-events', 'none')
            .text(item => item.label);

        if (primaryPollutant) {
            const primary = radarData.find(item => item.isPrimary);
            const isTopAxis = Math.abs(Math.sin(primary.angle)) < 0.001 && Math.cos(primary.angle) > 0;
            const labelRadius = radialScale(primary.aqi) + 13;
            const labelX = isTopAxis ? 0 : Math.sin(primary.angle) * labelRadius;
            const labelY = isTopAxis ? -radius - 23 : -Math.cos(primary.angle) * labelRadius;
            const badge = group.append('g')
                .attr('transform', `translate(${labelX},${labelY})`);
            badge.append('rect')
                .attr('x', -36)
                .attr('y', -8)
                .attr('width', 72)
                .attr('height', 16)
                .attr('rx', 8)
                .attr('fill', '#fef3c7')
                .attr('stroke', '#F4A022');
            badge.append('text')
                .attr('text-anchor', 'middle')
                .attr('dominant-baseline', 'middle')
                .attr('font-size', '9px')
                .attr('font-weight', 700)
                .attr('fill', '#9a5b00')
                .text('Main Driver');
        }
    }, [chartData, containerWidth, height, primaryPollutant]);

    return (
        <div ref={containerRef} className="relative w-full">
            {chartData.length ? (
                <svg ref={svgRef} className="block w-full" />
            ) : (
                <div className="flex h-80 items-center justify-center text-xs text-gray-500">
                    No pollutant sub-index data is available for this observation.
                </div>
            )}
            <div
                ref={tooltipRef}
                className="pointer-events-none absolute z-50 max-w-[90%] rounded border border-gray-200 bg-white p-2 text-xs shadow-lg"
                style={{ opacity: 0 }}
            />
        </div>
    );
}

export function D3DailyCalendarHeatmap({
    data = EMPTY_ARRAY,
    height = 320,
    startDate,
    endDate,
    selectedDate = null,
    onSelectDate = () => {},
}) {
    const chartData = useMemo(() => (Array.isArray(data) ? data : EMPTY_ARRAY), [data]);
    const containerRef = useRef(null);
    const svgRef = useRef(null);
    const tooltipRef = useRef(null);
    const containerWidth = useContainerWidth(containerRef);

    useEffect(() => {
        if (!svgRef.current) return;
        const svg = d3.select(svgRef.current);
        svg.selectAll('*').remove();

        const dailyValues = new Map();
        chartData.forEach(record => {
            const value = Number(record.daily_aqi);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(record.date || '') || !Number.isFinite(value) || value < 0 || value > 500) return;
            const parsedDate = d3.utcParse('%Y-%m-%d')(record.date);
            if (!parsedDate) return;
            const entries = dailyValues.get(record.date) || [];
            entries.push({ record, state: record.state || 'Observation', aqi: value });
            dailyValues.set(record.date, entries);
        });

        const rangeStart = startDate && d3.utcParse('%Y-%m-%d')(startDate);
        const rangeEnd = endDate && d3.utcParse('%Y-%m-%d')(endDate);
        const years = rangeStart && rangeEnd
            ? d3.range(rangeStart.getUTCFullYear(), rangeEnd.getUTCFullYear() + 1)
            : [...new Set([...dailyValues.keys()].map(date => Number(date.slice(0, 4))))].filter(Number.isFinite).sort((a, b) => a - b);
        if (!years.length || containerWidth <= 0) return;

        const left = 34;
        const right = 8;
        const top = 26;
        const gap = 2;
        const innerWidth = containerWidth - left - right;
        const width = containerWidth;
        const maxWeeks = d3.max(years, year => {
            const firstDay = new Date(Date.UTC(year, 0, 1)).getUTCDay();
            const daysInYear = (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 86400000;
            return Math.ceil((firstDay + daysInYear) / 7);
        });
        const maxCell = (innerWidth - (maxWeeks - 1) * gap) / maxWeeks;
        const step = maxCell + gap;
        const yearHeight = 7 * step + 28;
        const chartHeight = Math.max(height, top + years.length * yearHeight + 4);
        const tooltip = d3.select(tooltipRef.current);

        svg.attr('viewBox', `0 0 ${width} ${chartHeight}`)
            .attr('width', '100%')
            .attr('height', chartHeight)
            .attr('role', 'img')
            .attr('aria-label', 'Daily AQI calendar heatmap grouped by year, week, and weekday');

        const weekdayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        years.forEach((year, yearIndex) => {
            const yearTop = top + yearIndex * yearHeight;
            const group = svg.append('g').attr('transform', `translate(0,${yearTop})`);
            const yearStart = new Date(Date.UTC(year, 0, 1));
            const yearEnd = new Date(Date.UTC(year + 1, 0, 1));
            const daysInYear = d3.utcDay.count(yearStart, yearEnd);
            const weekCount = Math.ceil((yearStart.getUTCDay() + daysInYear) / 7);
            const cellWidth = (innerWidth - (weekCount - 1) * gap) / weekCount;
            const yearDates = d3.utcDays(yearStart, yearEnd).map(date => {
                const dateString = d3.utcFormat('%Y-%m-%d')(date);
                const dayOfYear = d3.utcDay.count(yearStart, date);
                return {
                    date: dateString,
                    week: Math.floor((dayOfYear + yearStart.getUTCDay()) / 7),
                    day: date.getUTCDay(),
                    entries: dailyValues.get(dateString) || [],
                };
            });

            group.append('text')
                .attr('x', 0)
                .attr('y', -9)
                .attr('font-size', '12px')
                .attr('font-weight', 600)
                .attr('fill', '#294A70')
                .text(String(year));

            weekdayLabels.forEach((label, day) => {
                group.append('text')
                    .attr('x', left - 5)
                    .attr('y', day * step + maxCell - 1)
                    .attr('text-anchor', 'end')
                    .attr('font-size', '9px')
                    .attr('fill', '#374151')
                    .text(label);
            });

            d3.utcMonths(yearStart, yearEnd).forEach(monthStart => {
                const dayOfYear = d3.utcDay.count(yearStart, monthStart);
                const week = Math.floor((dayOfYear + yearStart.getUTCDay()) / 7);
                group.append('text')
                    .attr('x', left + week * step)
                    .attr('y', -9)
                    .attr('font-size', '9px')
                    .attr('fill', '#374151')
                    .text(d3.utcFormat('%b')(monthStart));
            });

            group.selectAll('rect.day')
                .data(yearDates)
                .join('rect')
                .attr('class', 'day')
                .attr('x', day => left + day.week * step)
                .attr('y', day => day.day * step)
                .attr('width', cellWidth)
                .attr('height', maxCell)
                .attr('rx', 1)
                .attr('fill', day => {
                    const maxAQI = d3.max(day.entries, entry => entry.aqi);
                    return maxAQI === undefined ? 'transparent' : getAQICategory(maxAQI).color;
                })
                .attr('stroke', day => selectedDate === day.date ? '#294A70' : '#d1d5db')
                .attr('stroke-width', day => selectedDate === day.date ? 2 : 0.75)
                .attr('tabindex', day => day.entries.length ? 0 : -1)
                .attr('role', day => day.entries.length ? 'button' : null)
                .attr('aria-label', day => {
                    const maxAQI = d3.max(day.entries, entry => entry.aqi);
                    return maxAQI === undefined ? `${day.date}, no reading` : `${day.date}, maximum AQI ${maxAQI}`;
                })
                .on('mousemove focus', (event, day) => {
                    if (!day.entries.length) return;
                    const maxAQI = d3.max(day.entries, entry => entry.aqi);
                    const details = day.entries.map(entry => `${escapeHtml(entry.state)}: ${escapeHtml(entry.aqi)}`).join('<br>');
                    showTooltip(
                        tooltip,
                        containerRef.current,
                        event,
                        `<div class="font-semibold text-brand-header">${escapeHtml(day.date)}</div>
                        <div>Maximum daily AQI: ${escapeHtml(maxAQI)}</div>
                        ${day.entries.length > 1 ? `<div class="mt-1">${details}</div>` : ''}`,
                        18,
                    );
                })
                .on('mouseleave blur', () => tooltip.style('opacity', 0))
                .on('click', (event, day) => {
                    if (day.entries.length) onSelectDate(day.date);
                })
                .on('keydown', (event, day) => {
                    if (day.entries.length && (event.key === 'Enter' || event.key === ' ')) {
                        event.preventDefault();
                        onSelectDate(day.date);
                    }
                });
        });
    }, [chartData, containerWidth, height, startDate, endDate, selectedDate, onSelectDate]);

    return (
        <div className="w-full overflow-x-auto">
            <div ref={containerRef} className="relative min-w-[560px]">
                <svg ref={svgRef} className="block w-full" />
                <div
                    ref={tooltipRef}
                    className="pointer-events-none absolute z-50 max-w-[90%] rounded border border-gray-200 bg-white p-2 text-xs shadow-lg"
                    style={{ left: 0, opacity: 0, top: 0 }}
                />
            </div>
        </div>
    );
}

export function D3HourlyExposureHeatmap({ data = EMPTY_ARRAY, height = 230 }) {
    const chartData = useMemo(() => (Array.isArray(data) ? data : EMPTY_ARRAY), [data]);
    const containerRef = useRef(null);
    const svgRef = useRef(null);
    const tooltipRef = useRef(null);
    const containerWidth = useContainerWidth(containerRef);

    useEffect(() => {
        if (!svgRef.current) return;
        const svg = d3.select(svgRef.current);
        svg.selectAll('*').remove();
        if (!chartData.length || containerWidth <= 0) return;

        const left = 40;
        const top = 24;
        const width = containerWidth;
        const cellWidth = (width - left - 8) / 24;
        const cellHeight = Math.max(16, Math.min(26, (height - top - 8) / 7));
        const tooltip = d3.select(tooltipRef.current);
        const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        const cells = d3.rollups(
            chartData,
            records => ({
                meanAQI: d3.mean(records, record => record.aqi),
                records,
            }),
            record => new Date(`${record.date}T00:00:00Z`).getUTCDay(),
            record => record.hour,
        ).flatMap(([day, hours]) => hours.map(([hour, summary]) => ({ day, hour, ...summary })));

        svg.attr('viewBox', `0 0 ${width} ${height}`)
            .attr('width', '100%')
            .attr('height', height)
            .attr('role', 'img')
            .attr('aria-label', 'Hourly AQI heatmap by hour and day of week');

        const group = svg.append('g');
        dayLabels.forEach((label, day) => {
            group.append('text')
                .attr('x', left - 6)
                .attr('y', top + day * cellHeight + cellHeight / 2 + 3)
                .attr('text-anchor', 'end')
                .attr('font-size', '10px')
                .attr('fill', '#374151')
                .text(label);
        });
        d3.range(24).forEach(hour => {
            if (hour % 3 !== 0) return;
            group.append('text')
                .attr('x', left + hour * cellWidth + cellWidth / 2)
                .attr('y', 14)
                .attr('text-anchor', 'middle')
                .attr('font-size', '9px')
                .attr('fill', '#374151')
                .text(String(hour).padStart(2, '0'));
        });
        group.selectAll('rect.hour-cell')
            .data(cells)
            .join('rect')
            .attr('class', 'hour-cell')
            .attr('x', cell => left + cell.hour * cellWidth + 1)
            .attr('y', cell => top + cell.day * cellHeight + 1)
            .attr('width', Math.max(1, cellWidth - 2))
            .attr('height', Math.max(1, cellHeight - 2))
            .attr('fill', cell => getAQICategory(cell.meanAQI).color)
            .attr('stroke', '#ffffff')
            .attr('tabindex', 0)
            .attr('role', 'graphics-symbol')
            .attr('aria-label', cell => `${dayLabels[cell.day]}, hour ${cell.hour}, mean AQI ${cell.meanAQI.toFixed(1)}`)
            .on('mousemove focus', (event, cell) => {
                const values = cell.records.map(record => `${escapeHtml(record.date)}: ${escapeHtml(record.aqi)}`).join('<br>');
                showTooltip(
                    tooltip,
                    containerRef.current,
                    event,
                    `<div class="font-semibold text-brand-header">${escapeHtml(dayLabels[cell.day])} · ${escapeHtml(String(cell.hour).padStart(2, '0'))}:00</div>
                    <div>Mean AQI: ${escapeHtml(cell.meanAQI.toFixed(1))}</div>
                    ${values}`,
                    18,
                );
            })
            .on('mouseleave blur', () => tooltip.style('opacity', 0));
    }, [chartData, containerWidth, height]);

    return (
        <div ref={containerRef} className="relative w-full">
            <svg ref={svgRef} className="block w-full" />
            <div
                ref={tooltipRef}
                className="pointer-events-none absolute z-50 max-w-[90%] rounded border border-gray-200 bg-white p-2 text-xs shadow-lg"
                style={{ opacity: 0 }}
            />
        </div>
    );
}

export function D3HistoricalTimeline({ data = [], height = 340 }) {
    const chartData = Array.isArray(data) ? data : [];
    const columns = [
        column('date', 'Date'),
        column('daily_aqi', 'Daily AQI', {
            format: value => Number.isFinite(Number(value)) ? Number(value).toFixed(2) : '—',
        }),
        column('aqi_category', 'AQI category'),
        column('high_aqi_alert', 'High AQI alert', {
            format: value => value ? 'Yes' : 'No',
        }),
        ...[
            ['pm25', 'PM2.5 mean / max'],
            ['pm10', 'PM10 mean / max'],
            ['o3', 'Ozone mean / max'],
            ['no2', 'NO2 mean / max'],
            ['so2', 'SO2 mean / max'],
        ].map(([key, label]) => column(key, label, {
            getValue: row => row.pollutants?.[key],
            format: formatPollutantReading,
        })),
    ];

    return (
        <InteractiveChartFrame
            data={chartData}
            rowKey={row => `${row.date}-${row.state}`}
            columns={columns}
            height={height}
            title="Historical AQI"
            renderChart={(chartHeight, selectedKey, onSelect, chartId) => (
                <HistoricalTimelineChart
                    data={chartData}
                    height={chartHeight}
                    selectedKey={selectedKey}
                    onSelect={onSelect}
                    chartId={chartId}
                />
            )}
        />
    );
}

export function D3MonthlyBarChart({ data = [], height = 280 }) {
    const chartData = Array.isArray(data) ? data : [];
    const columns = [
        column('month_name', 'Month'),
        column('month_num', 'Month Number'),
        column('avg_aqi', 'Average AQI'),
        column('max_aqi', 'Peak AQI'),
        column('record_count', 'Observation Count'),
    ];

    return (
        <InteractiveChartFrame
            data={chartData}
            rowKey={row => String(row.month_num)}
            columns={columns}
            height={height}
            title="Monthly Air Quality"
            renderChart={(chartHeight, selectedKey, onSelect) => (
                <MonthlyBarChart
                    data={chartData}
                    height={chartHeight}
                    selectedKey={selectedKey}
                    onSelect={onSelect}
                />
            )}
        />
    );
}

export function D3RiskMatrixScatter({ data = [], userPoint = null, height = 340 }) {
    const chartData = Array.isArray(data) ? data : [];
    const columns = [
        column('id'),
        column('age'),
        column('p_hat', 'Vulnerability Probability'),
        column('simulated_aqi', 'Simulated AQI'),
        column('zone_id'),
        column('zone_name'),
        column('has_asthma'),
        column('has_copd'),
        column('is_smoker'),
    ];

    return (
        <InteractiveChartFrame
            data={chartData}
            rowKey={row => String(row.id)}
            columns={columns}
            height={height}
            title="CDC Risk Matrix"
            renderChart={(chartHeight, selectedKey, onSelect) => (
                <RiskMatrixScatter
                    data={chartData}
                    userPoint={userPoint}
                    height={chartHeight}
                    selectedKey={selectedKey}
                    onSelect={onSelect}
                />
            )}
        />
    );
}

export function D3RadialGauge({ aqi = 75, whoScore = 3, maxAQI = 500, size = 260 }) {
    const safeMaxAQI = Number.isFinite(maxAQI) && maxAQI > 0 ? maxAQI : 500;
    const safeAQI = Number.isFinite(aqi) ? Math.max(0, Math.min(safeMaxAQI, aqi)) : 0;
    const safeWhoScore = Number.isFinite(whoScore) ? whoScore : 0;
    const safeSize = Number.isFinite(size) && size > 0 ? size : 260;
    const row = { aqi: Math.round(safeAQI), who_aqhi: safeWhoScore, max_aqi: safeMaxAQI };

    return (
        <InteractiveChartFrame
            data={[row]}
            rowKey={item => String(item.aqi)}
            columns={[
                column('aqi', 'Composite AQI'),
                column('who_aqhi', 'WHO AQHI'),
                column('max_aqi', 'AQI Scale Maximum'),
            ]}
            height={safeSize}
            title="AQI Risk Gauge"
            renderChart={(_, selectedKey, onSelect) => (
                <RadialGauge
                    aqi={safeAQI}
                    whoScore={safeWhoScore}
                    maxAQI={safeMaxAQI}
                    size={safeSize}
                    selectedKey={selectedKey}
                    onSelect={onSelect}
                />
            )}
        />
    );
}

export function D3HourlyLineChart({ data = [], height = 200, domain = [0, 500] }) {
    const chartData = Array.isArray(data) ? data : [];
    const columns = [column('time', 'Time'), column('aqi', 'AQI')];

    return (
        <InteractiveChartFrame
            data={chartData}
            rowKey={row => row.time}
            columns={columns}
            height={height}
            title="Hourly AQI"
            renderChart={(chartHeight, selectedKey, onSelect) => (
                <HourlyLineChart
                    data={chartData}
                    height={chartHeight}
                    domain={domain}
                    selectedKey={selectedKey}
                    onSelect={onSelect}
                />
            )}
        />
    );
}