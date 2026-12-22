/**
 * Web Audio API synthesized notification sound generator (Apple-inspired chimes).
 * Zero external audio files required, runs 100% locally and offline.
 */

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedAudioContext) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      try {
        sharedAudioContext = new AudioContextClass();
      } catch {
        sharedAudioContext = null;
      }
    }
  }
  if (sharedAudioContext && sharedAudioContext.state === 'suspended') {
    sharedAudioContext.resume().catch(() => {});
  }
  return sharedAudioContext;
}

const STORAGE_KEY = 'ezisale_notification_sound';

export function isNotificationSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  const stored = localStorage.getItem(STORAGE_KEY);
  return stored !== 'false';
}

export function setNotificationSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, enabled ? 'true' : 'false');
}

export function toggleNotificationSound(): boolean {
  const next = !isNotificationSoundEnabled();
  setNotificationSoundEnabled(next);
  return next;
}

/**
 * Plays a synthesized chime sound based on notification priority.
 */
export function playNotificationChime(priority: 'normal' | 'important' | 'urgent' = 'normal'): void {
  if (!isNotificationSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  try {
    if (priority === 'urgent') {
      // Urgent: Two prompt alert pings (B5 - 987.77 Hz, repeated)
      [0, 0.18, 0.36].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(987.77, now + offset);

        gain.gain.setValueAtTime(0.25, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.12);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + offset);
        osc.stop(now + offset + 0.13);
      });
    } else if (priority === 'important') {
      // Important: 3 rising melodious tones (E5 659.25Hz -> A5 880Hz -> C#6 1108.73Hz)
      const tones = [
        { freq: 659.25, start: 0, dur: 0.2 },
        { freq: 880.0, start: 0.1, dur: 0.25 },
        { freq: 1108.73, start: 0.22, dur: 0.45 }
      ];

      tones.forEach(({ freq, start, dur }) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + start);

        gain.gain.setValueAtTime(0.2, now + start);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + start);
        osc.stop(now + start + dur);
      });
    } else {
      // Normal: Elegant two-tone Apple-style chime (A5 880Hz -> E6 1318.51Hz)
      const tones = [
        { freq: 880.0, start: 0, dur: 0.22 },
        { freq: 1318.51, start: 0.08, dur: 0.4 }
      ];

      tones.forEach(({ freq, start, dur }) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + start);

        gain.gain.setValueAtTime(0.18, now + start);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + start);
        osc.stop(now + start + dur);
      });
    }
  } catch (err) {
    // Gracefully handle browser audio limitations
    console.debug('[soundChime] audio playback bypassed:', err);
  }
}
