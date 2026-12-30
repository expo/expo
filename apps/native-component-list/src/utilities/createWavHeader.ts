type WavFormat = {
  size: number;
  sampleRate: number;
  channels: number;
  encoding: 'float32' | 'int16';
};

export function createWavHeader({ size, sampleRate, channels, encoding }: WavFormat) {
  const bytesPerSample = encoding === 'float32' ? 4 : 2;
  const bytesPerFrame = channels * bytesPerSample;
  const bytes = new Uint8Array(44);
  const view = new DataView(bytes.buffer);
  const ascii = (offset: number, text: string) =>
    [...text].forEach((char, index) => view.setUint8(offset + index, char.charCodeAt(0)));
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + size, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, encoding === 'float32' ? 3 : 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerFrame, true);
  view.setUint16(32, bytesPerFrame, true);
  view.setUint16(34, bytesPerSample * 8, true);
  ascii(36, 'data');
  view.setUint32(40, size, true);
  return bytes;
}
