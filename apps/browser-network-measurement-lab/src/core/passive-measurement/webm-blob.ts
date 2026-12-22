import { createRandomPayload } from '../shared/payload';

export interface BusinessUploadBlob {
  blob: Blob;
  source: 'webm' | 'random';
  mimeType: string;
  size: number;
}

const WEBM_MIME_CANDIDATES = ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'];

/**
 * 通过 canvas.captureStream + MediaRecorder 生成一段短视频 WebM Blob，
 * 贴近视频录制、视频上传等真实业务场景。不支持时返回 null，由调用方降级为随机数据。
 */
export const createWebmBlob = async (durationMs = 1200): Promise<Blob | null> => {
  if (typeof MediaRecorder === 'undefined' || typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 240;
  const context2d = canvas.getContext('2d');
  if (!context2d || typeof canvas.captureStream !== 'function') return null;

  const mimeType = WEBM_MIME_CANDIDATES.find((candidate) =>
    MediaRecorder.isTypeSupported(candidate),
  );
  if (!mimeType) return null;

  let stream: MediaStream | null = null;
  let intervalId: number | null = null;
  try {
    stream = canvas.captureStream(15);
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks: Blob[] = [];
    const recordingDone = new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onerror = () => {
        reject(new Error('MediaRecorder 录制失败'));
      };
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: mimeType }));
      };
    });

    let frame = 0;
    const drawFrame = (): void => {
      frame += 1;
      const offset = (frame * 6) % 320;
      const gradient = context2d.createLinearGradient(offset - 320, 0, offset, 240);
      gradient.addColorStop(0, '#0ea5e9');
      gradient.addColorStop(0.5, '#6366f1');
      gradient.addColorStop(1, '#22c55e');
      context2d.fillStyle = gradient;
      context2d.fillRect(0, 0, 320, 240);
      context2d.fillStyle = 'rgba(255,255,255,0.85)';
      context2d.font = 'bold 22px monospace';
      context2d.fillText(`BNML ${frame.toString().padStart(3, '0')}`, 24, 128);
    };
    drawFrame();
    intervalId = window.setInterval(drawFrame, 66);
    recorder.start(100);
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, durationMs);
    });
    recorder.stop();
    const blob = await recordingDone;
    return blob.size > 0 ? blob : null;
  } catch {
    return null;
  } finally {
    if (intervalId !== null) window.clearInterval(intervalId);
    stream?.getTracks().forEach((track) => track.stop());
  }
};

export const createBusinessUploadBlob = async (
  fallbackSizeBytes: number,
  preferWebm: boolean,
): Promise<BusinessUploadBlob> => {
  if (preferWebm) {
    const webmBlob = await createWebmBlob(1200);
    if (webmBlob) {
      return {
        blob: webmBlob,
        source: 'webm',
        mimeType: webmBlob.type || 'video/webm',
        size: webmBlob.size,
      };
    }
  }
  const size = Math.max(1024, Math.floor(fallbackSizeBytes));
  const blob = new Blob([createRandomPayload(size)], { type: 'application/octet-stream' });
  return {
    blob,
    source: 'random',
    mimeType: 'application/octet-stream',
    size: blob.size,
  };
};
