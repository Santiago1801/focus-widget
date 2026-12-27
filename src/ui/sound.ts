import type { AppEvent } from '../application/engine';

const NOTES: Record<AppEvent, number[]> = {
  focusEnded: [659, 523],
  breakEnded: [523, 659],
  alert: [587, 587, 784],
  satDown: [523],
};

let audio: AudioContext | null = null;

/** Soft generated tones, so there are no sound files to ship. */
export function chime(event: AppEvent): void {
  audio ??= new AudioContext();
  const start = audio.currentTime + 0.02;
  NOTES[event].forEach((frequency, i) => {
    const at = start + i * 0.18;
    const tone = audio!.createOscillator();
    const volume = audio!.createGain();
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0, at);
    volume.gain.linearRampToValueAtTime(0.12, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
    tone.connect(volume).connect(audio!.destination);
    tone.start(at);
    tone.stop(at + 0.55);
  });
}
