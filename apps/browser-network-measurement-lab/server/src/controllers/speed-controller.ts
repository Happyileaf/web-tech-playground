import type { Request, Response } from 'express';
import { serverConfig } from '../config.ts';
import { parseDownloadSize, streamDownloadPayload } from '../services/download-service.ts';
import { receiveUploadStream } from '../services/upload-service.ts';

const setNoStoreHeaders = (res: Response): void => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Timing-Allow-Origin', '*');
};

export const handleHealth = (_req: Request, res: Response): void => {
  setNoStoreHeaders(res);
  res.json({
    status: 'ok',
    service: 'browser-network-measurement-lab-speed-server',
    version: '1.0.0',
    region: serverConfig.region,
    timestamp: Date.now(),
    uptimeSec: Math.round(process.uptime()),
  });
};

export const handlePing = (req: Request, res: Response): void => {
  const startedAt = performance.now();
  setNoStoreHeaders(res);
  res.setHeader('Server-Timing', `server;dur=${(performance.now() - startedAt).toFixed(2)}`);
  res.json({
    ok: true,
    ts: Date.now(),
    region: serverConfig.region,
    echo: typeof req.query.t === 'string' ? req.query.t : null,
  });
};

export const handleDownload = async (req: Request, res: Response): Promise<void> => {
  const { size, error } = parseDownloadSize(req.query.size);
  if (error) {
    setNoStoreHeaders(res);
    res.status(400).json({ ok: false, error });
    return;
  }
  await streamDownloadPayload(req, res, size);
};

export const handleUpload = async (req: Request, res: Response): Promise<void> => {
  const startedAt = performance.now();
  setNoStoreHeaders(res);
  const result = await receiveUploadStream(req);

  if (result.exceededLimit) {
    res.setHeader('Connection', 'close');
    res.status(413).json({
      ok: false,
      error: `上传数据超过上限（${serverConfig.maxUploadBytes} 字节）`,
      receivedBytes: result.receivedBytes,
    });
    return;
  }

  if (result.aborted) {
    res.status(499).json({
      ok: false,
      error: '客户端在上传完成前中断了请求',
      receivedBytes: result.receivedBytes,
      durationMs: Math.round(result.durationMs),
    });
    return;
  }

  const declaredLength = Number(req.headers['content-length'] ?? 0);
  res.setHeader('Server-Timing', `server;dur=${(performance.now() - startedAt).toFixed(2)}`);
  res.json({
    ok: true,
    receivedBytes: result.receivedBytes,
    declaredBytes: Number.isFinite(declaredLength) ? declaredLength : null,
    durationMs: Number(result.durationMs.toFixed(2)),
    serverReceivedAt: Date.now(),
    region: serverConfig.region,
  });
};
