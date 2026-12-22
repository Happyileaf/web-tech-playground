import type { NetworkConnectionSnapshot } from '../measurement-model/types';

export interface NavigatorConnectionLike {
  readonly effectiveType?: string;
  readonly downlink?: number;
  readonly rtt?: number;
  readonly saveData?: boolean;
  readonly type?: string;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

export const getNavigatorConnection = (): NavigatorConnectionLike | null => {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { connection?: NavigatorConnectionLike };
  return nav.connection ?? null;
};

export const readConnectionSnapshot = (): NetworkConnectionSnapshot | undefined => {
  const connection = getNavigatorConnection();
  if (!connection) return undefined;
  return {
    effectiveType: connection.effectiveType ?? null,
    downlink: typeof connection.downlink === 'number' ? connection.downlink : null,
    rtt: typeof connection.rtt === 'number' ? connection.rtt : null,
    saveData: typeof connection.saveData === 'boolean' ? connection.saveData : null,
  };
};
