export interface ListenerHub<T> {
  subscribe: (listener: (value: T) => void) => () => void;
  emit: (value: T) => void;
  clear: () => void;
}

export const createListenerHub = <T>(): ListenerHub<T> => {
  const listeners = new Set<(value: T) => void>();
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit: (value) => {
      for (const listener of [...listeners]) {
        listener(value);
      }
    },
    clear: () => {
      listeners.clear();
    },
  };
};
