import type { NextFunction, Request, Response } from 'express';

export const notFoundHandler = (req: Request, res: Response): void => {
  res.status(404).json({
    ok: false,
    error: `未找到接口：${req.method} ${req.path}`,
  });
};

export const errorHandler = (
  error: Error,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  if (res.headersSent) {
    res.end();
    return;
  }
  res.status(500).json({
    ok: false,
    error: error.message || '服务器内部错误',
  });
};
