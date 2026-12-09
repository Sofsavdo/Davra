/**
 * Tiny sound layer for quiz rounds: WebAudio beeps (no audio files) and read-aloud of English
 * text through the browser's speechSynthesis. Everything is best-effort and silent on failure.
 */
const MUTE_KEY = 'davra.sound.muted';
const READ_KEY = 'davra.sound.autoread';

let ctx: AudioContext | null = null;

export function isMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}
export function setMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    /* private mode */
  }
  if (muted) stopSpeaking();
}
export function isAutoRead(): boolean {
  try {
    return localStorage.getItem(READ_KEY) === '1';
  } catch {
    return false;
  }
}
export function setAutoRead(on: boolean): void {
  try {
    localStorage.setItem(READ_KEY, on ? '1' : '0');
  } catch {
    /* private mode */
  }
}

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  return ctx;
}

function beep(
  freq: number,
  start: number,
  dur: number,
  gain = 0.06,
  type: OscillatorType = 'sine',
) {
  const c = audio();
  if (!c) return;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  const t0 = c.currentTime + start;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export type Sfx = 'tap' | 'tick' | 'finish' | 'next';

/** Plays a short effect unless the user muted sound. */
export function playSfx(kind: Sfx): void {
  if (isMuted()) return;
  try {
    if (kind === 'tap') beep(660, 0, 0.09, 0.05);
    else if (kind === 'next') beep(880, 0, 0.05, 0.025, 'triangle');
    else if (kind === 'tick') beep(1000, 0, 0.05, 0.04, 'square');
    else {
      beep(523, 0, 0.16);
      beep(659, 0.14, 0.16);
      beep(784, 0.28, 0.3);
    }
  } catch {
    /* audio blocked */
  }
}

export function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopSpeaking(): void {
  if (speechSupported()) window.speechSynthesis.cancel();
}

/** Reads English text aloud with an English voice when one exists. */
export function speakEnglish(text: string): void {
  if (!speechSupported() || isMuted()) return;
  const clean = text.replace(/_{2,}|\.{3,}|…/g, ' blank ').trim();
  if (!clean) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = 'en-US';
  u.rate = 0.9;
  const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith('en'));
  if (voice) u.voice = voice;
  synth.speak(u);
}

/**
 * Picks the English part to read out of a question: a quoted word or phrase (“word”, "word",
 * ‘word’) wins, otherwise a text that is mostly Latin letters is read whole. Returns null when
 * there is nothing English to read.
 */
export function englishToSpeak(text: string): string | null {
  const quoted = /[«“"‘'‹]([A-Za-z][^»”"’'›]{0,80})[»”"’'›]/.exec(text);
  if (quoted?.[1]) return quoted[1];
  const letters = text.replace(/[^\p{L}]/gu, '');
  const latin = text.replace(/[^A-Za-z]/g, '');
  if (letters.length > 0 && latin.length / letters.length > 0.8) return text;
  return null;
}
