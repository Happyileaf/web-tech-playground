import { useEffect, useMemo, useRef } from 'react';
import * as echarts from 'echarts';
import type { TimeSeriesSeries } from '../core/data-analysis/summarize';

interface RealtimeChartProps {
  series: TimeSeriesSeries[];
  metricLabel: string;
  unit: string;
  height?: number;
  windowMs?: number;
  emptyText?: string;
}

const CHART_COLORS = [
  '#f6821f',
  '#0051c3',
  '#16a34a',
  '#d97706',
  '#dc2626',
  '#0891b2',
  '#7c3aed',
  '#65a30d',
];

export const RealtimeChart = ({
  series,
  metricLabel,
  unit,
  height = 320,
  windowMs,
  emptyText = '暂无测量数据，开始实验后将在此绘制实时曲线',
}: RealtimeChartProps) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  const filteredSeries = useMemo(() => {
    if (!windowMs) return series;
    const threshold = Date.now() - windowMs;
    return series
      .map((item) => ({
        ...item,
        data: item.data.filter((point) => point.timestamp >= threshold),
      }))
      .filter((item) => item.data.length > 0);
  }, [series, windowMs]);

  const hasData = filteredSeries.some((item) => item.data.length > 0);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !hasData) return;

    if (!chartRef.current) {
      chartRef.current = echarts.init(container, undefined, { renderer: 'canvas' });
    }
    const chart = chartRef.current;

    const option: echarts.EChartsOption = {
      backgroundColor: 'transparent',
      color: CHART_COLORS,
      animationDuration: 300,
      grid: { left: 8, right: 18, top: 52, bottom: 8, containLabel: true },
      legend: {
        type: 'scroll',
        top: 2,
        left: 0,
        right: 0,
        itemWidth: 14,
        itemHeight: 8,
        textStyle: { color: '#5f5f59', fontSize: 11 },
        inactiveColor: '#b0b0aa',
        pageTextStyle: { color: '#73736c' },
        pageIconColor: '#73736c',
        pageIconInactiveColor: '#c4c4bf',
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#ffffff',
        borderColor: '#e3e3df',
        borderWidth: 1,
        textStyle: { color: '#1d1d1b', fontSize: 12 },
        extraCssText: 'box-shadow: 0 4px 12px rgba(16, 24, 40, 0.08);',
        axisPointer: { type: 'line', lineStyle: { color: '#c4c4bf', type: 'dashed' } },
        valueFormatter: (value) => {
          const numeric = typeof value === 'number' ? value : Number(value);
          if (!Number.isFinite(numeric)) return '—';
          return `${numeric.toFixed(2)} ${unit}`;
        },
      },
      xAxis: {
        type: 'time',
        axisLine: { lineStyle: { color: '#d4d4d0' } },
        axisTick: { show: false },
        axisLabel: { color: '#73736c', fontSize: 11, hideOverlap: true },
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        name: unit,
        nameTextStyle: { color: '#73736c', fontSize: 11, padding: [0, 0, 0, -20] },
        axisLabel: {
          color: '#73736c',
          fontSize: 11,
          formatter: (value: number) => {
            if (Math.abs(value) >= 100) return value.toFixed(0);
            if (Math.abs(value) >= 10) return value.toFixed(1);
            return value.toFixed(2);
          },
        },
        splitLine: { lineStyle: { color: '#ededeb', type: 'dashed' } },
      },
      series: filteredSeries.map((item) => ({
        name: item.name,
        type: 'line',
        smooth: 0.2,
        showSymbol: item.data.length <= 24,
        symbol: 'circle',
        symbolSize: 4,
        connectNulls: true,
        lineStyle: { width: 2 },
        emphasis: { focus: 'series' },
        data: item.data.map((point) => [point.timestamp, Number(point.value.toFixed(3))]),
      })),
    };

    chart.setOption(option, { notMerge: true });
  }, [filteredSeries, hasData, unit, metricLabel]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => {
      chartRef.current?.resize();
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
    };
  }, []);

  useEffect(
    () => () => {
      chartRef.current?.dispose();
      chartRef.current = null;
    },
    [],
  );

  if (!hasData) {
    return (
      <div
        className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-[#d4d4d0] bg-[#fafaf9] text-center"
        style={{ height }}
      >
        <p className="text-sm text-[#73736c]">{emptyText}</p>
        <p className="text-xs text-[#a3a39c]">当前指标：{metricLabel}</p>
      </div>
    );
  }

  return <div ref={containerRef} style={{ height }} className="w-full" />;
};
