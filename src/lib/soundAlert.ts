const SOUND_PREF_KEY = 'model_app_hotel_booking_sound_enabled';

let sharedAudioCtx: AudioContext | null = null;
let unlockListenersInstalled = false;

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    webkitAudioContext?: typeof AudioContext;
  };
  return window.AudioContext || win.webkitAudioContext || null;
}

function getOrCreateAudioContext(): AudioContext | null {
  const Ctx = getAudioContextClass();
  if (!Ctx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctx();
  }
  return sharedAudioCtx;
}

export function isBookingSoundEnabled(): boolean {
  try {
    const val = localStorage.getItem(SOUND_PREF_KEY);
    return val !== 'false';
  } catch {
    return true;
  }
}

export function setBookingSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export async function unlockAudioContext(): Promise<void> {
  try {
    const ctx = getOrCreateAudioContext();
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume();
    }
  } catch {
    // ignore autoplay unlock errors before user interaction
  }
}

export function installSoundUnlockListener(): () => void {
  if (typeof window === 'undefined' || unlockListenersInstalled) {
    return () => {};
  }
  unlockListenersInstalled = true;
  const handler = () => {
    void unlockAudioContext();
  };
  window.addEventListener('pointerdown', handler, { passive: true });
  window.addEventListener('keydown', handler, { passive: true });
  window.addEventListener('touchstart', handler, { passive: true });
  return () => {
    unlockListenersInstalled = false;
    window.removeEventListener('pointerdown', handler);
    window.removeEventListener('keydown', handler);
    window.removeEventListener('touchstart', handler);
  };
}

function scheduleTone(
  ctx: AudioContext,
  destination: AudioNode,
  freq: number,
  startTime: number,
  duration: number,
  peakGain = 0.45
): void {
  const oscMain = ctx.createOscillator();
  const oscHarmonic = ctx.createOscillator();
  const gain = ctx.createGain();

  oscMain.type = 'triangle';
  oscMain.frequency.setValueAtTime(freq, startTime);

  oscHarmonic.type = 'sine';
  oscHarmonic.frequency.setValueAtTime(freq * 2, startTime);

  const harmGain = ctx.createGain();
  harmGain.gain.setValueAtTime(0.35, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(peakGain * 0.65, startTime + duration * 0.45);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  oscMain.connect(gain);
  oscHarmonic.connect(harmGain);
  harmGain.connect(gain);
  gain.connect(destination);

  oscMain.start(startTime);
  oscHarmonic.start(startTime);
  oscMain.stop(startTime + duration + 0.03);
  oscHarmonic.stop(startTime + duration + 0.03);
}

/**
 * Plays a loud, clear multi-chime reception bell sound to alert staff
 * when a new online room or meeting booking arrives.
 */
export async function playOnlineBookingAlertSound(
  kind: 'room' | 'meeting' | 'general' = 'room',
  forcePlay = false
): Promise<boolean> {
  if (!forcePlay && !isBookingSoundEnabled()) {
    return false;
  }

  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-14, ctx.currentTime);
    compressor.knee.setValueAtTime(20, ctx.currentTime);
    compressor.ratio.setValueAtTime(6, ctx.currentTime);
    compressor.attack.setValueAtTime(0.005, ctx.currentTime);
    compressor.release.setValueAtTime(0.15, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.9, ctx.currentTime);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    const now = ctx.currentTime + 0.03;

    // Distinct bright reception bell pattern (repeated twice so staff definitely hears it)
    const pattern =
      kind === 'meeting'
        ? [
            { freq: 587.33, offset: 0.0, dur: 0.22 }, // D5
            { freq: 739.99, offset: 0.16, dur: 0.22 }, // F#5
            { freq: 880.0, offset: 0.32, dur: 0.26 }, // A5
            { freq: 1174.66, offset: 0.5, dur: 0.45 }, // D6
            { freq: 587.33, offset: 1.05, dur: 0.22 },
            { freq: 739.99, offset: 1.21, dur: 0.22 },
            { freq: 880.0, offset: 1.37, dur: 0.26 },
            { freq: 1174.66, offset: 1.55, dur: 0.55 },
          ]
        : [
            { freq: 659.25, offset: 0.0, dur: 0.2 }, // E5
            { freq: 830.61, offset: 0.15, dur: 0.2 }, // G#5
            { freq: 987.77, offset: 0.3, dur: 0.25 }, // B5
            { freq: 1318.51, offset: 0.46, dur: 0.48 }, // E6
            { freq: 659.25, offset: 1.02, dur: 0.2 },
            { freq: 830.61, offset: 1.17, dur: 0.2 },
            { freq: 987.77, offset: 1.32, dur: 0.25 },
            { freq: 1318.51, offset: 1.48, dur: 0.55 },
          ];

    for (const note of pattern) {
      scheduleTone(ctx, compressor, note.freq, now + note.offset, note.dur, 0.55);
    }

    return true;
  } catch {
    return false;
  }
}
