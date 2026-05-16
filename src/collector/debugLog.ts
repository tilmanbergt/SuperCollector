export const COLLECTOR_LOG_PREFIX = '[SuperCollector]';

type CollectorLoggingConfig = {
  debug: boolean;
  verbose: boolean;
};

const collectorLoggingConfig: CollectorLoggingConfig = {
  debug: true,
  verbose: false,
};

export function setCollectorLoggingConfig(
  patch: Partial<CollectorLoggingConfig>,
): void {
  collectorLoggingConfig.debug =
    patch.debug ?? collectorLoggingConfig.debug;
  collectorLoggingConfig.verbose =
    patch.verbose ?? collectorLoggingConfig.verbose;

  console.log(
    `${COLLECTOR_LOG_PREFIX} logging config`,
    JSON.stringify(collectorLoggingConfig),
  );
}

function stringifyData(data: unknown): string {
  try {
    return JSON.stringify(data);
  } catch {
    return String(data);
  }
}

export function logDebug(message: string, data?: unknown): void {
  if (!collectorLoggingConfig.debug) {
    return;
  }

  if (data === undefined) {
    console.log(`${COLLECTOR_LOG_PREFIX} ${message}`);
    return;
  }

  console.log(`${COLLECTOR_LOG_PREFIX} ${message}`, stringifyData(data));
}

export function logVerbose(message: string, data?: unknown): void {
  if (!collectorLoggingConfig.debug || !collectorLoggingConfig.verbose) {
    return;
  }

  if (data === undefined) {
    console.log(`${COLLECTOR_LOG_PREFIX} VERBOSE: ${message}`);
    return;
  }

  console.log(
    `${COLLECTOR_LOG_PREFIX} VERBOSE: ${message}`,
    stringifyData(data),
  );
}

export function logUserStatus(message: string, data?: unknown): string {
  logDebug(`USER_STATUS: ${message}`, data);
  return message;
}

export function logWarn(message: string, data?: unknown): void {
  if (data === undefined) {
    console.warn(`${COLLECTOR_LOG_PREFIX} WARN: ${message}`);
    return;
  }

  console.warn(`${COLLECTOR_LOG_PREFIX} WARN: ${message}`, stringifyData(data));
}

export function logError(message: string, error?: unknown, data?: unknown): void {
  const payload = {
    error:
      error instanceof Error
        ? {name: error.name, message: error.message, stack: error.stack}
        : String(error),
    data,
  };

  console.error(
    `${COLLECTOR_LOG_PREFIX} ERROR: ${message}`,
    stringifyData(payload),
  );
}