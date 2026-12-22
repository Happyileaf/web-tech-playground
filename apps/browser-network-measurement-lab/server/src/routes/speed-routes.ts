import { Router } from 'express';
import {
  handleDownload,
  handleHealth,
  handlePing,
  handleUpload,
} from '../controllers/speed-controller.ts';

export const createSpeedRouter = (): Router => {
  const router = Router();

  router.get('/health', handleHealth);
  router.get('/speed/download', handleDownload);
  router.post('/speed/upload', handleUpload);
  router.get('/speed/ping', handlePing);

  return router;
};
