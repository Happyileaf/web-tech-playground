export const serverConfig = {
  port: Number(process.env.PORT ?? 8787),
  host: process.env.HOST ?? '0.0.0.0',
  region: process.env.SPEED_SERVER_REGION ?? 'local',
  maxDownloadBytes: 200 * 1024 * 1024,
  defaultDownloadBytes: 1024 * 1024,
  maxUploadBytes: 300 * 1024 * 1024,
};
