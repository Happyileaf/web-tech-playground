export const normalizeBaseUrl = (baseUrl: string): string => baseUrl.trim().replace(/\/+$/, '');

export const buildApiUrl = (baseUrl: string, path: string): string => `${normalizeBaseUrl(baseUrl)}${path}`;

/**
 * 判断请求是否属于平台自身的测速/健康检查请求。
 * 被动观测会记录所有请求，但分析业务网络表现时需要将内部测速流量区分开。
 */
export const isInternalMeasurementUrl = (url: string): boolean => {
  try {
    const parsed = new URL(url, window.location.origin);
    return (
      parsed.pathname.startsWith('/api/speed/') ||
      parsed.pathname === '/api/health' ||
      parsed.pathname === '/__down' ||
      parsed.pathname === '/__up'
    );
  } catch {
    return false;
  }
};

export const resolveAbsoluteUrl = (url: string): string => {
  try {
    return new URL(url, window.location.origin).toString();
  } catch {
    return url;
  }
};
