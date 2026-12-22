import type {
  Experiment,
  ExperimentError,
  Measurement,
  Observation,
} from '../measurement-model/types';
import { getDatabase } from './db';

export const saveExperiment = async (experiment: Experiment): Promise<void> => {
  const database = await getDatabase();
  await database.put('experiments', experiment);
};

export const getExperimentById = async (experimentId: string): Promise<Experiment | null> => {
  const database = await getDatabase();
  const experiment = await database.get('experiments', experimentId);
  return experiment ?? null;
};

export const listExperiments = async (): Promise<Experiment[]> => {
  const database = await getDatabase();
  const experiments = await database.getAll('experiments');
  return experiments.sort((a, b) => b.startTime - a.startTime);
};

export const addMeasurement = async (record: Measurement): Promise<void> => {
  const database = await getDatabase();
  await database.put('measurements', record);
};

export const addObservation = async (record: Observation): Promise<void> => {
  const database = await getDatabase();
  await database.put('observations', record);
};

export const addExperimentError = async (record: ExperimentError): Promise<void> => {
  const database = await getDatabase();
  await database.put('errors', record);
};

const sortByTimestamp = <T extends { timestamp: number }>(records: T[]): T[] =>
  records.sort((a, b) => a.timestamp - b.timestamp);

export const getMeasurementsByExperiment = async (
  experimentId: string,
): Promise<Measurement[]> => {
  const database = await getDatabase();
  const records = await database.getAllFromIndex(
    'measurements',
    'by-experiment',
    experimentId,
  );
  return sortByTimestamp(records);
};

export const getObservationsByExperiment = async (
  experimentId: string,
): Promise<Observation[]> => {
  const database = await getDatabase();
  const records = await database.getAllFromIndex(
    'observations',
    'by-experiment',
    experimentId,
  );
  return sortByTimestamp(records);
};

export const getErrorsByExperiment = async (
  experimentId: string,
): Promise<ExperimentError[]> => {
  const database = await getDatabase();
  const records = await database.getAllFromIndex('errors', 'by-experiment', experimentId);
  return sortByTimestamp(records);
};

export const deleteExperimentById = async (experimentId: string): Promise<void> => {
  const database = await getDatabase();
  const transaction = database.transaction(
    ['experiments', 'measurements', 'observations', 'errors'],
    'readwrite',
  );

  const stores = ['measurements', 'observations', 'errors'] as const;
  for (const storeName of stores) {
    const index = transaction.objectStore(storeName).index('by-experiment');
    let cursor = await index.openCursor(IDBKeyRange.only(experimentId));
    while (cursor) {
      await cursor.delete();
      cursor = await cursor.continue();
    }
  }
  await transaction.objectStore('experiments').delete(experimentId);
  await transaction.done;
};
