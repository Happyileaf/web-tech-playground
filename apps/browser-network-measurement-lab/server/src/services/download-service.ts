import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { serverConfig } from '../config.ts';

const CHUNK_SIZE = 64 * 1024;
const ENTROPY_POOL_SIZE = 1024 * 1024;

let entropyPool: Buffer | null = null;

const getEntropyPool = (): Buffer => {
  if (!entropyPool) {
    entropyPool = randomBytes(ENTROPY_POOL_SIZE);
  }
  return entropyPool;
};

export const parseDownloadSize = (rawSize: unknown): { size: number; error?: string } => {
  if (rawSize === undefined || rawSize === '') {
    return { size: serverConfig.defaultDownloadBytes };
  }
  const size = Number(rawSize);
  if (!Number.isFinite(size) || !Number.isInteger(size) || size <= 0) {
    return { size: 0, error: 'size 必须为正整数（字节）' };
  }
  if (size > serverConfig.maxDownloadBytes) {
    return {
      size: 0,
      error: `size 超过上限，最大允许 ${serverConfig.maxDownloadBytes} 字节`,
    };
  }
  return { size };
};

/**
 * 以高熵二进制数据流式返回指定字节数，不使用压缩中间件，保证实际传输字节数可控。
 */
export const streamDownloadPayload = (
  req: Request,
  res: Response,
  sizeBytes: number,
): Promise<void> =>
  new Promise((resolve) => {
    const requestStartedAt = performance.now();
    const pool = getEntropyPool();

    res.status(200);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(sizeBytes));
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Content-Encoding', 'identity');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Timing-Allow-Origin', '*');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Server-Timing');
    res.setHeader('Server-Timing', `server;dur=${(performance.now() - requestStartedAt).toFixed(2)}`);

    let remaining = sizeBytes;
    let poolOffset = 0;
    let clientClosed = false;
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      res.removeListener('close', handleClose);
      res.removeListener('drain', handleDrain);
      resolve();
    };

    const handleClose = () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
      finish();
    };

    const handleDrain = () => {
      writeNext();
    };

    const writeNext = () => {
      if (clientClosed || settled) return;
      while (remaining > 0) {
        const chunkLength = Math.min(CHUNK_SIZE, remaining, pool.length - poolOffset);
        const chunk = pool.subarray(poolOffset, poolOffset + chunkLength);
        poolOffset += chunkLength;
        if (poolOffset >= pool.length) poolOffset = 0;
        remaining -= chunkLength;

        const canContinue = res.write(chunk);
        if (!canContinue) {
          res.once('drain', handleDrain);
          return;
        }
      }
      if (remaining <= 0) {
        res.end(() => {
          finish();
        });
      }
    };

    res.on('close', handleClose);
    req.on('error', () => {
      finish();
    });
    writeNext();
  });
