import type { Request } from 'express';
import { serverConfig } from '../config.ts';

export interface UploadReceiveResult {
  receivedBytes: number;
  durationMs: number;
  aborted: boolean;
  exceededLimit: boolean;
}

/**
 * 完整消费请求体并统计实际接收字节数，不持久化测试数据。
 */
export const receiveUploadStream = (req: Request): Promise<UploadReceiveResult> =>
  new Promise((resolve) => {
    const startedAt = performance.now();
    const declaredLength = Number(req.headers['content-length'] ?? 0);
    if (Number.isFinite(declaredLength) && declaredLength > serverConfig.maxUploadBytes) {
      req.resume();
      resolve({
        receivedBytes: 0,
        durationMs: performance.now() - startedAt,
        aborted: false,
        exceededLimit: true,
      });
      return;
    }

    let receivedBytes = 0;
    let settled = false;
    let aborted = false;
    let exceededLimit = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      req.removeListener('data', handleData);
      req.removeListener('end', handleEnd);
      req.removeListener('error', handleError);
      req.removeListener('aborted', handleAborted);
      resolve({
        receivedBytes,
        durationMs: performance.now() - startedAt,
        aborted,
        exceededLimit,
      });
    };

    const handleData = (chunk: Buffer) => {
      receivedBytes += chunk.byteLength;
      if (receivedBytes > serverConfig.maxUploadBytes) {
        exceededLimit = true;
        req.pause();
        finish();
      }
    };

    const handleEnd = () => {
      finish();
    };

    const handleError = () => {
      aborted = true;
      finish();
    };

    const handleAborted = () => {
      aborted = true;
      finish();
    };

    req.on('data', handleData);
    req.on('end', handleEnd);
    req.on('error', handleError);
    req.on('aborted', handleAborted);
  });
