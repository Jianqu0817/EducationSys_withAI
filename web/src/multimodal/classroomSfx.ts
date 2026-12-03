import { audioEngine, getClassroomAudioContext } from './audioEngine';

type ClassroomSound = 'blackboard_patch' | 'whiteboard_patch' | 'page' | 'evidence_logged';

function noiseBuffer(context: AudioContext, seconds: number): AudioBuffer {
  const buffer = context.createBuffer(1, Math.ceil(seconds * context.sampleRate), context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1;
  return buffer;
}

function filteredNoise(context: AudioContext, duration: number, frequency: number, volume: number, delay = 0) {
  const noise = context.createBufferSource();
  noise.buffer = noiseBuffer(context, duration);
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = 0.7;
  const gain = context.createGain();
  const start = context.currentTime + delay;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + duration * 0.21);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  noise.connect(filter).connect(gain).connect(context.destination);
  noise.start(start);
}

function bell(context: AudioContext) {
  for (const [frequency, volume, delay] of [[554.37, 0.018, 0], [831, 0.009, 0.06]]) {
    const oscillator = context.createOscillator();
    oscillator.frequency.value = frequency;
    const gain = context.createGain();
    const start = context.currentTime + delay;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.33);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.33);
  }
}

class ClassroomSfx {
  private enabled = false;
  private whiteNoise = false;
  private ambient?: { source: AudioBufferSourceNode; gain: GainNode };

  setEnabled(enabled: boolean) { this.enabled = enabled; }

  async unlock() {
    await audioEngine.unlock();
    this.startWhiteNoise();
  }

  play(sound: ClassroomSound) {
    if (!this.enabled || typeof AudioContext === 'undefined') return;
    const context = getClassroomAudioContext();
    if (context.state !== 'running') return;
    switch (sound) {
      case 'blackboard_patch':
      case 'whiteboard_patch':
        filteredNoise(context, 0.09, 3100, 0.036);
        filteredNoise(context, 0.05, 2500, 0.023, 0.10);
        break;
      case 'page':
        filteredNoise(context, 0.18, 1050, 0.045);
        break;
      case 'evidence_logged':
        bell(context);
        break;
    }
  }

  setWhiteNoise(enabled: boolean) {
    this.whiteNoise = enabled;
    if (enabled) this.startWhiteNoise();
    else this.stop();
  }

  private startWhiteNoise() {
    if (!this.whiteNoise || this.ambient || typeof AudioContext === 'undefined') return;
    const context = getClassroomAudioContext();
    if (context.state !== 'running') return;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer(context, 2);
    source.loop = true;
    const gain = context.createGain();
    gain.gain.value = 0.008;
    source.connect(gain).connect(context.destination);
    this.ambient = { source, gain };
    source.start();
  }

  stop() {
    if (!this.ambient) return;
    this.ambient.source.stop();
    this.ambient.source.disconnect();
    this.ambient.gain.disconnect();
    this.ambient = undefined;
  }
}

export const classroomSfx = new ClassroomSfx();
