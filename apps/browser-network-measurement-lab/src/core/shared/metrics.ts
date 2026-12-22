/**
 * 平台内吞吐量统一使用二进制 Mbps：
 * 1 Mbps = 1024 * 1024 bit / s
 * 与需求文档公式保持一致：字节数 × 8 / 耗时(秒) / 1024 / 1024
 */
export const bytesToMbps = (bytes: number, durationMs: number): number => {
  if (durationMs <= 0 || bytes <= 0) return 0;
  return (bytes * 8) / (durationMs / 1000) / 1024 / 1024;
};

/** Cloudflare SDK 输出的带宽单位为 bit/s（bps），转换为平台统一的二进制 Mbps */
export const bpsToMbps = (bps: number): number => {
  if (!Number.isFinite(bps) || bps <= 0) return 0;
  return bps / 1024 / 1024;
};

export const roundMetric = (value: number, digits = 3): number => {
  if (!Number.isFinite(value)) return 0;
  return Number(value.toFixed(digits));
};
