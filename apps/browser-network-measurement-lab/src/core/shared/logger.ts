const BNML_LOG_PREFIX = '[BNML]';

export const bnmlLogError = (scope: string, error: unknown): void => {
  console.error(`${BNML_LOG_PREFIX}[${scope}]`, error);
};

export const bnmlLogWarn = (scope: string, message: string, detail?: unknown): void => {
  if (detail === undefined) {
    console.warn(`${BNML_LOG_PREFIX}[${scope}]`, message);
    return;
  }
  console.warn(`${BNML_LOG_PREFIX}[${scope}]`, message, detail);
};
