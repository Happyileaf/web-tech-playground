/**
 * 生成高熵随机字节，用于上传测速与业务上传模拟，避免数据被压缩影响传输字节数。
 * 使用 xorshift32 伪随机序列，避免大文件下 crypto.getRandomValues 的调用开销。
 */
export const createRandomPayload = (sizeBytes: number): Uint8Array<ArrayBuffer> => {
  const size = Math.max(0, Math.floor(sizeBytes));
  const payload = new Uint8Array(size);
  let state = (Date.now() ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < size; i += 4) {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    payload[i] = state & 0xff;
    if (i + 1 < size) payload[i + 1] = (state >>> 8) & 0xff;
    if (i + 2 < size) payload[i + 2] = (state >>> 16) & 0xff;
    if (i + 3 < size) payload[i + 3] = (state >>> 24) & 0xff;
  }
  return payload;
};
