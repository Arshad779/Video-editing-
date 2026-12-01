export type BuiltinSfxId = 'whoosh' | 'rev' | 'boom' | 'shutter' | 'bassdrop';

function encodeWavBlob(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Generates real decodable WAV sound effects in-browser so built-in
 * Audio -> Sound Effects buttons add genuine playable audio clips with waveforms.
 */
export function buildBuiltinSfxFile(id: BuiltinSfxId): File {
  const sampleRate = 44100;
  let durationSec = 0.8;
  if (id === 'rev') durationSec = 1.6;
  else if (id === 'boom') durationSec = 1.4;
  else if (id === 'shutter') durationSec = 0.25;
  else if (id === 'bassdrop') durationSec = 1.2;

  const len = Math.floor(sampleRate * durationSec);
  const out = new Float32Array(len);

  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    const p = i / len;
    if (id === 'whoosh') {
      const env = Math.sin(Math.PI * p);
      const noise = Math.random() * 2 - 1;
      const sweep = Math.sin(2 * Math.PI * (220 + 900 * p) * t) * 0.25;
      out[i] = (noise * 0.55 + sweep) * env * 0.65;
    } else if (id === 'rev') {
      const freq = 55 + 160 * Math.pow(Math.sin(Math.PI * p), 1.4);
      phase += (2 * Math.PI * freq) / sampleRate;
      const saw = ((phase / Math.PI) % 2) - 1;
      const rumble = Math.sin(phase * 0.5) * 0.5 + saw * 0.35 + Math.sin(phase * 2) * 0.25;
      const env = Math.min(1, p * 6) * Math.min(1, (1 - p) * 4);
      out[i] = rumble * env * 0.65;
    } else if (id === 'boom') {
      const freq = 110 * Math.exp(-3.2 * t) + 32;
      phase += (2 * Math.PI * freq) / sampleRate;
      const env = Math.exp(-2.8 * t);
      const hit = (Math.random() * 2 - 1) * Math.exp(-18 * t) * 0.35;
      out[i] = (Math.sin(phase) * env * 0.85 + hit) * 0.8;
    } else if (id === 'shutter') {
      const click1 = t < 0.04 ? (Math.random() * 2 - 1) * Math.exp(-90 * t) : 0;
      const click2 = t > 0.07 && t < 0.13 ? (Math.random() * 2 - 1) * Math.exp(-95 * (t - 0.07)) : 0;
      out[i] = (click1 + click2) * 0.85;
    } else {
      // bassdrop
      const freq = 150 * Math.pow(0.22, p);
      phase += (2 * Math.PI * freq) / sampleRate;
      const env = Math.min(1, p * 12) * Math.exp(-1.9 * t);
      out[i] = Math.sin(phase) * env * 0.85;
    }
  }

  const labels: Record<BuiltinSfxId, string> = {
    whoosh: 'SFX_Whoosh_Transition.wav',
    rev: 'SFX_TwinTurbo_Engine_Rev.wav',
    boom: 'SFX_Cinematic_Impact_Boom.wav',
    shutter: 'SFX_Camera_Shutter.wav',
    bassdrop: 'SFX_Sub_Bass_Drop.wav',
  };

  const blob = encodeWavBlob(out, sampleRate);
  return new File([blob], labels[id], { type: 'audio/wav' });
}
