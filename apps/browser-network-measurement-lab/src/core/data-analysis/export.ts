import type {
  Experiment,
  ExperimentError,
  Measurement,
  Observation,
} from '../measurement-model/types';
import {
  buildMethodSnapshots,
  buildReportInsights,
  deriveStatusesFromRecords,
} from './summarize';

const escapeCsvCell = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'string' ? value : String(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
};

const buildFileBaseName = (experiment: Experiment): string => {
  const safeName =
    experiment.name
      .trim()
      .replace(/[^\w\u4e00-\u9fa5-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'experiment';
  const timePart = new Date(experiment.startTime).toISOString().replace(/[:.]/g, '-');
  return `bnml_${safeName}_${timePart}`;
};

export const buildExperimentExportJson = (
  experiment: Experiment,
  measurements: Measurement[],
  observations: Observation[],
  errors: ExperimentError[],
): Record<string, unknown> => {
  const methodIds = experiment.config.selectedMethodIds;
  const statuses = deriveStatusesFromRecords(methodIds, measurements, observations, errors);
  const snapshots = buildMethodSnapshots({
    methodIds,
    measurements,
    observations,
    errors,
    statuses,
  });
  const insights = buildReportInsights({ experiment, snapshots, errors });
  return {
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    experiment,
    environment: experiment.environment,
    config: experiment.config,
    measurements,
    observations,
    errors,
    analysis: {
      methodSnapshots: snapshots,
      differences: insights.differences,
      conclusions: insights.conclusions,
    },
  };
};

export const buildExperimentCsv = (
  experiment: Experiment,
  measurements: Measurement[],
  observations: Observation[],
  errors: ExperimentError[],
): string => {
  const headers = [
    'recordType',
    'experimentId',
    'methodId',
    'timestamp',
    'isoTime',
    'metricOrType',
    'value',
    'unit',
    'durationMs',
    'bytesTransferred',
    'dataJson',
  ];
  const rows: string[][] = [];

  for (const record of measurements) {
    rows.push([
      'measurement',
      experiment.id,
      record.methodId,
      String(record.timestamp),
      new Date(record.timestamp).toISOString(),
      record.metric,
      String(record.value),
      record.unit,
      record.duration !== undefined ? String(record.duration) : '',
      record.bytesTransferred !== undefined ? String(record.bytesTransferred) : '',
      JSON.stringify(record.metadata ?? {}),
    ]);
  }

  for (const record of observations) {
    rows.push([
      'observation',
      experiment.id,
      record.methodId,
      String(record.timestamp),
      new Date(record.timestamp).toISOString(),
      record.type,
      '',
      '',
      '',
      '',
      JSON.stringify(record.data ?? {}),
    ]);
  }

  for (const record of errors) {
    rows.push([
      'error',
      experiment.id,
      record.methodId,
      String(record.timestamp),
      new Date(record.timestamp).toISOString(),
      'error',
      '',
      '',
      '',
      '',
      JSON.stringify({ message: record.message, ...(record.metadata ?? {}) }),
    ]);
  }

  rows.sort((a, b) => Number(a[3]) - Number(b[3]));

  const lines = [headers.join(','), ...rows.map((row) => row.map(escapeCsvCell).join(','))];
  return `\uFEFF${lines.join('\r\n')}`;
};

export const downloadTextFile = (
  filename: string,
  content: string,
  mimeType: string,
): void => {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
};

export const exportExperimentAsJson = (
  experiment: Experiment,
  measurements: Measurement[],
  observations: Observation[],
  errors: ExperimentError[],
): void => {
  const payload = buildExperimentExportJson(experiment, measurements, observations, errors);
  downloadTextFile(
    `${buildFileBaseName(experiment)}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8',
  );
};

export const exportExperimentAsCsv = (
  experiment: Experiment,
  measurements: Measurement[],
  observations: Observation[],
  errors: ExperimentError[],
): void => {
  const csv = buildExperimentCsv(experiment, measurements, observations, errors);
  downloadTextFile(`${buildFileBaseName(experiment)}.csv`, csv, 'text/csv;charset=utf-8');
};
