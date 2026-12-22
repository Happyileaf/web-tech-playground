import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  Experiment,
  ExperimentError,
  Measurement,
  Observation,
} from '../measurement-model/types';

interface BnmlDatabase extends DBSchema {
  experiments: {
    key: string;
    value: Experiment;
  };
  measurements: {
    key: string;
    value: Measurement;
    indexes: { 'by-experiment': string };
  };
  observations: {
    key: string;
    value: Observation;
    indexes: { 'by-experiment': string };
  };
  errors: {
    key: string;
    value: ExperimentError;
    indexes: { 'by-experiment': string };
  };
}

const DATABASE_NAME = 'browser-network-measurement-lab';
const DATABASE_VERSION = 1;

let databasePromise: Promise<IDBPDatabase<BnmlDatabase>> | null = null;

export const getDatabase = (): Promise<IDBPDatabase<BnmlDatabase>> => {
  if (!databasePromise) {
    databasePromise = openDB<BnmlDatabase>(DATABASE_NAME, DATABASE_VERSION, {
      upgrade(database) {
        database.createObjectStore('experiments', { keyPath: 'id' });

        const measurementStore = database.createObjectStore('measurements', {
          keyPath: 'id',
        });
        measurementStore.createIndex('by-experiment', 'experimentId');

        const observationStore = database.createObjectStore('observations', {
          keyPath: 'id',
        });
        observationStore.createIndex('by-experiment', 'experimentId');

        const errorStore = database.createObjectStore('errors', { keyPath: 'id' });
        errorStore.createIndex('by-experiment', 'experimentId');
      },
    });
  }
  return databasePromise;
};
