import type { ExperimentEnvironment } from '../measurement-model/types';
import { readConnectionSnapshot } from '../native-network-api/connection';

const detectBrowser = (userAgent: string): string => {
  const edge = userAgent.match(/Edg\/([\d.]+)/);
  if (edge) return `Edge ${edge[1]}`;
  const opera = userAgent.match(/OPR\/([\d.]+)/);
  if (opera) return `Opera ${opera[1]}`;
  const firefox = userAgent.match(/Firefox\/([\d.]+)/);
  if (firefox) return `Firefox ${firefox[1]}`;
  const chrome = userAgent.match(/Chrome\/([\d.]+)/);
  if (chrome) return `Chrome ${chrome[1]}`;
  const safari = userAgent.match(/Version\/([\d.]+).*Safari/);
  if (safari) return `Safari ${safari[1]}`;
  return 'Unknown';
};

const detectOperatingSystem = (userAgent: string): string => {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'iOS';
  if (/Android/i.test(userAgent)) return 'Android';
  if (/Windows NT/i.test(userAgent)) return 'Windows';
  if (/Mac OS X/i.test(userAgent)) return 'macOS';
  if (/CrOS/i.test(userAgent)) return 'ChromeOS';
  if (/Linux/i.test(userAgent)) return 'Linux';
  return 'Unknown';
};

export const collectExperimentEnvironment = (): ExperimentEnvironment => {
  const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  return {
    userAgent,
    browser: detectBrowser(userAgent),
    operatingSystem: detectOperatingSystem(userAgent),
    connection: readConnectionSnapshot(),
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    timestamp: Date.now(),
  };
};
