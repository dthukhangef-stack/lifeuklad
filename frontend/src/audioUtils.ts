/**
 * Converts any browser-decodable audio Blob (.webm, .mp3, .m4a, .ogg, .wav)
 * into a standard 16 kHz, 16-bit, mono PCM WAV Blob using Web Audio API.
 * Ensures 100% compatibility on Windows 11 Smart App Control without unsigned FFmpeg/CTranslate2 DLLs.
 */
export async function convertBlobToWav16k(
  blob: Blob
): Promise<{ wavBlob: Blob; durationSec: number }> {
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) {
    return { wavBlob: blob, durationSec: 0 };
  }

  const arrayBuffer = await blob.arrayBuffer();
  const tempCtx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await tempCtx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    tempCtx.close().catch(() => {});
  }

  const targetRate = 16000;
  const frameCount = Math.max(1, Math.ceil(decoded.duration * targetRate));
  const offline = new OfflineAudioContext(1, frameCount, targetRate);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start(0);
  const rendered = await offline.startRendering();
  const channelData = rendered.getChannelData(0);

  const pcmBytes = channelData.length * 2;
  const wavBuffer = new ArrayBuffer(44 + pcmBytes);
  const view = new DataView(wavBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // format = 1 (PCM)
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, pcmBytes, true);

  let offset = 44;
  for (let i = 0; i < channelData.length; i++) {
    const s = Math.max(-1, Math.min(1, channelData[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return {
    wavBlob: new Blob([wavBuffer], { type: 'audio/wav' }),
    durationSec: decoded.duration,
  };
}
