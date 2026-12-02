import { fetchTts } from '../app/connection';
import type { TtsInput } from '../app/protocol';
import type { Beat } from '../components/classroom/BeatPlayer';

export type AudioState = {
  enabled: boolean;
  muted: boolean;
  volume: number;
  status: 'idle' | 'loading' | 'playing';
  error: string | null;
  beat: Beat | null;
  completed: boolean;
};

type Clip = { key: string; input: TtsInput };
type Prefetch = { key: string; controller: AbortController; audio: Promise<Blob> };
type LoadAudio = (signal: AbortSignal) => Promise<Response | Blob>;
type Playback = { controller: AbortController; beat: Beat | null };

let classroomContext: AudioContext | undefined;

export function getClassroomAudioContext(): AudioContext {
  classroomContext ??= new AudioContext();
  return classroomContext;
}

function speakableBeat(beat: Beat | null, personaId: string, emotion?: string): Clip | null {
  if (!beat || beat.role !== 'assistant' || !beat.text.trim()) return null;
  const cue = beat.cues.findLast(item => item.type === 'stage_directive');
  const input = { text: beat.text, persona_id: personaId, emotion: emotion ?? cue?.payload.emotion ?? 'neutral' };
  return { key: JSON.stringify([beat.turnId, beat.index, input]), input };
}

function mediaEvent(target: EventTarget, event: string, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    function cleanup() {
      target.removeEventListener(event, success);
      target.removeEventListener('error', failure);
      signal.removeEventListener('abort', abort);
    }
    function success() { cleanup(); resolve(); }
    function failure() { cleanup(); reject(new Error('语音无法解码或播放。')); }
    function abort() { cleanup(); reject(signal.reason); }
    signal.throwIfAborted();
    target.addEventListener(event, success, { once: true });
    target.addEventListener('error', failure, { once: true });
    signal.addEventListener('abort', abort, { once: true });
  });
}

async function appendMp3(media: MediaSource, stream: ReadableStream<Uint8Array>, signal: AbortSignal) {
  await mediaEvent(media, 'sourceopen', signal);
  const buffer = media.addSourceBuffer('audio/mpeg');
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await readAudio(() => reader.read(), signal);
      if (done) break;
      signal.throwIfAborted();
      buffer.appendBuffer(Uint8Array.from(value));
      await mediaEvent(buffer, 'updateend', signal);
    }
    if (media.readyState === 'open') media.endOfStream();
  } finally {
    reader.releaseLock();
  }
}

async function readAudio<T>(read: () => Promise<T>, signal: AbortSignal): Promise<T> {
  try {
    return await read();
  } catch {
    signal.throwIfAborted();
    throw new Error('语音传输中断，请重试。');
  }
}

class ClassroomAudioEngine {
  private state: AudioState = { enabled: false, muted: false, volume: 0.8, status: 'idle', error: null, beat: null, completed: false };
  private readonly listeners = new Set<() => void>();
  private readonly mouthListeners = new Set<(level: number) => void>();
  private currentKey: string | null = null;
  private nextClip: Clip | null = null;
  private currentReady = false;
  private prefetch?: Prefetch;
  private active?: Playback;
  private unlocked?: Promise<void>;
  private gain?: GainNode;
  private mouthLevel = 0;

  getState = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  subscribeMouth = (listener: (level: number) => void) => {
    this.mouthListeners.add(listener);
    listener(this.mouthLevel);
    return () => { this.mouthListeners.delete(listener); };
  };

  private update(state: Partial<AudioState>) {
    this.state = { ...this.state, ...state };
    this.listeners.forEach(listener => listener());
  }

  private broadcastMouth(level: number) {
    this.mouthLevel = level;
    this.mouthListeners.forEach(listener => listener(level));
  }

  setEnabled(enabled: boolean) {
    if (this.state.enabled === enabled) return;
    this.update({ enabled });
    if (!enabled) this.stop();
  }

  setMuted(muted: boolean) {
    this.update({ muted });
    this.updateVolume();
  }

  setVolume(volume: number) {
    this.update({ volume: Math.min(1, Math.max(0, volume)) });
    this.updateVolume();
  }

  private updateVolume() {
    if (this.gain) this.gain.gain.value = this.state.muted ? 0 : this.state.volume;
  }

  // Invoke from a click/key gesture before render-driven playback starts.
  unlock(): Promise<void> {
    if (typeof AudioContext === 'undefined') return Promise.resolve();
    const context = getClassroomAudioContext();
    if (context.state === 'running') return Promise.resolve();
    this.unlocked ??= context.resume().finally(() => { this.unlocked = undefined; });
    return this.unlocked;
  }

  stop() {
    this.active?.controller.abort();
    this.active = undefined;
    this.clearQueue();
    this.broadcastMouth(0);
    this.update({ status: 'idle', beat: null, completed: false });
  }

  stopClassroom() {
    if (this.active && !this.active.beat) return;
    this.stop();
  }

  retry() {
    this.stopClassroom();
    if (this.state.error) this.update({ error: null });
  }

  private clearQueue() {
    this.prefetch?.controller.abort();
    this.prefetch = undefined;
    this.currentKey = null;
    this.currentReady = false;
    this.nextClip = null;
  }

  playBeat(beat: Beat | null, next: Beat | null, personaId: string, emotion?: string, nextEmotion?: string) {
    if (!this.state.enabled || this.state.error) return;
    const clip = speakableBeat(beat, personaId, emotion);
    const nextClip = speakableBeat(next, personaId, nextEmotion);
    const key = clip?.key ?? null;
    this.nextClip = nextClip?.key === key ? null : nextClip;

    if (this.currentKey !== key) {
      this.currentKey = key;
      this.currentReady = false;
      this.active?.controller.abort();
      this.active = undefined;
      const ready = clip && this.prefetch?.key === key ? this.prefetch : undefined;
      if (this.prefetch !== ready) this.prefetch?.controller.abort();
      this.prefetch = undefined;
      if (clip && beat) {
        const controller = ready?.controller ?? new AbortController();
        const load: LoadAudio = ready ? () => ready.audio : signal => fetchTts(clip.input, signal);
        void this.play(load, { controller, beat }, () => {
          if (controller.signal.aborted) return;
          this.currentReady = true;
          this.prefetchNext();
        }).catch(() => { /* State carries the error for the classroom. */ });
      } else {
        this.broadcastMouth(0);
        this.update({ status: 'idle', beat: null, completed: false });
      }
    }
    this.prefetchNext();
  }

  private prefetchNext() {
    const clip = this.currentReady ? this.nextClip : null;
    if (clip?.key === this.prefetch?.key) return;
    this.prefetch?.controller.abort();
    this.prefetch = undefined;
    if (!clip) return;
    const controller = new AbortController();
    const { signal } = controller;
    const audio = fetchTts(clip.input, signal).then(response => readAudio(() => response.blob(), signal));
    // Keep a failed prefetch until promotion so this beat does not submit a second request.
    void audio.catch(() => undefined);
    this.prefetch = { key: clip.key, controller, audio };
  }

  playPreview(load: (signal: AbortSignal) => Promise<Response>, volume: number): Promise<void> {
    const unlocked = this.unlock();
    this.active?.controller.abort();
    return this.play(async signal => { await unlocked; signal.throwIfAborted(); return load(signal); },
      { controller: new AbortController(), beat: null }, undefined, volume);
  }

  private async play(load: LoadAudio, playback: Playback, onPlayable?: () => void, previewVolume?: number): Promise<void> {
    const { controller, beat } = playback;
    const { signal } = controller;
    this.active = playback;
    this.broadcastMouth(0);
    this.update({ status: 'loading', beat, completed: false });
    let completed = false;
    let classroomError: string | undefined;
    try {
      if (typeof AudioContext === 'undefined') throw new Error('当前浏览器不支持课堂音频播放。');
      await this.unlocked;
      signal.throwIfAborted();
      const context = getClassroomAudioContext();
      if (context.state !== 'running') throw new Error('点击课堂后即可播放语音。');
      const audio = await load(signal);
      signal.throwIfAborted();
      await this.playMedia(context, audio, signal, onPlayable, previewVolume);
      completed = true;
    } catch (error) {
      if (!signal.aborted) {
        if (beat) classroomError = error instanceof Error ? error.message : '语音播放失败。';
        controller.abort();
      }
      throw error;
    } finally {
      if (this.active === playback) {
        this.active = undefined;
        this.broadcastMouth(0);
        if (classroomError) this.clearQueue();
        this.update({ status: 'idle', completed, ...(classroomError ? { error: classroomError } : {}) });
      }
    }
  }

  private async playMedia(context: AudioContext, audio: Response | Blob, signal: AbortSignal,
    onPlayable?: () => void, previewVolume?: number) {
    const stream = audio instanceof Response ? audio.body : null;
    const media = stream && typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported('audio/mpeg')
      ? new MediaSource() : null;
    const mediaData = media ?? (audio instanceof Response ? await readAudio(() => audio.blob(), signal) : audio);
    signal.throwIfAborted();
    const url = URL.createObjectURL(mediaData);
    const player = new Audio();
    const source = context.createMediaElementSource(player);
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    const samples = new Float32Array(analyser.fftSize);
    const gain = context.createGain();
    if (previewVolume === undefined) {
      this.gain = gain;
      this.updateVolume();
    } else {
      gain.gain.value = previewVolume;
    }
    source.connect(analyser).connect(gain).connect(context.destination);
    let animation = 0;
    const trackMouth = () => {
      if (signal.aborted) return;
      analyser.getFloatTimeDomainData(samples);
      let energy = 0;
      for (const sample of samples) energy += sample * sample;
      this.broadcastMouth(Math.min(1, Math.sqrt(energy / samples.length) * 4.5));
      animation = requestAnimationFrame(trackMouth);
    };
    player.addEventListener('playing', () => {
      if (signal.aborted) return;
      this.update({ status: 'playing' });
      if (!animation) animation = requestAnimationFrame(trackMouth);
    });
    try {
      const buffered = media && stream ? appendMp3(media, stream, signal) : Promise.resolve();
      const ended = mediaEvent(player, 'ended', signal);
      player.src = url;
      const playable = Promise.all([buffered, player.play()]).then(() => onPlayable?.());
      await Promise.all([playable, ended]);
    } finally {
      cancelAnimationFrame(animation);
      player.pause();
      player.removeAttribute('src');
      player.load();
      source.disconnect();
      analyser.disconnect();
      gain.disconnect();
      if (this.gain === gain) this.gain = undefined;
      URL.revokeObjectURL(url);
    }
  }
}

export const audioEngine = new ClassroomAudioEngine();
