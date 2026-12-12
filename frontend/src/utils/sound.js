const SOUND_STORAGE_KEY = 'livechat_sound_enabled';
let sharedAudioCtx = null;

export function getSoundEnabled() {
  const raw = localStorage.getItem(SOUND_STORAGE_KEY);
  return raw === null ? true : raw === 'true';
}

export function setSoundEnabled(enabled) {
  localStorage.setItem(SOUND_STORAGE_KEY, String(Boolean(enabled)));
}

/**
 * Phat am thanh thong bao nhe nhang bang Web Audio API (khong can file nhac ngoai)
 */
export function playNotificationSound(kind = 'message') {
  if (!getSoundEnabled()) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }

    const now = sharedAudioCtx.currentTime;
    const notes = kind === 'session' ? [523.25, 659.25, 783.99] : [659.25, 880];

    notes.forEach((freq, idx) => {
      const osc = sharedAudioCtx.createOscillator();
      const gain = sharedAudioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);

      gain.gain.setValueAtTime(0.001, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.06, now + idx * 0.08 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.14);

      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.15);
    });
  } catch {
    // Bo qua neu trinh duyet chan autoplay truoc khi co thao tac nguoi dung
  }
}
