export interface NumericStats {
  count: number;
  mean: number;
  min: number;
  max: number;
  p50: number;
  p95: number;
}

export const percentile = (sortedValues: number[], p: number): number => {
  if (sortedValues.length === 0) return 0;
  if (sortedValues.length === 1) return sortedValues[0];
  const position = (sortedValues.length - 1) * p;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sortedValues[lower];
  const weight = position - lower;
  return sortedValues[lower] * (1 - weight) + sortedValues[upper] * weight;
};

export const computeNumericStats = (values: number[]): NumericStats | null => {
  const validValues = values.filter((value) => Number.isFinite(value));
  if (validValues.length === 0) return null;
  const sorted = [...validValues].sort((a, b) => a - b);
  const sum = sorted.reduce((total, value) => total + value, 0);
  return {
    count: sorted.length,
    mean: sum / sorted.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
  };
};

export const computeFailureRatePercent = (failures: number, successes: number): number | null => {
  const total = failures + successes;
  if (total <= 0) return null;
  return (failures / total) * 100;
};
