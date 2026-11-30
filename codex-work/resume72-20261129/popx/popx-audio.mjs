import { SoundEngine } from '../../native72-20261119/changes/dedicated-resume/shared/native-audio.mjs';

/** Dedicated PopX samples on the existing shared mute/pause implementation. */
export class PopXAudio extends SoundEngine {
  constructor(media) {
    super(261.63, 'zplay72_popx_v1'); this.media = media; this.bank = media.manifest.audio ?? {};
    this.nativeBank = { volumes: {} }; this.effectsEnabled = true; this.backgroundGain = this.bank.music?.gain ?? 0.5;
    this.audioSamples = Object.fromEntries(Object.entries(this.bank).filter(([key]) => key !== 'music').map(([key, value]) => [key, value.asset]));
  }
  preload() {
    const context = this.context; if (!context || this.disposed) return Promise.resolve(false);
    if (this.sampleContext === context && this.sampleLoad) return this.sampleLoad;
    this.sampleContext = context;
    this.sampleLoad = Promise.all(Object.entries(this.audioSamples).map(async ([name, asset]) => {
      const data = this.media.bytes.get(asset); if (!data) return;
      const decoded = await context.decodeAudioData(data.slice(0));
      if (!this.disposed && this.context === context) this.samples.set(name, decoded);
    })).then(() => true).catch(() => { if (this.context === context) this.sampleLoad = null; return false; });
    return this.sampleLoad;
  }
  preloadBackground() {
    const context = this.context, asset = this.bank.music?.asset;
    if (!context || !asset || this.disposed) return Promise.resolve(false);
    if (this.backgroundContext === context && this.backgroundLoad) return this.backgroundLoad;
    this.backgroundContext = context;
    const data = this.media.bytes.get(asset); if (!data) return Promise.resolve(false);
    this.backgroundLoad = context.decodeAudioData(data.slice(0)).then(buffer => {
      if (this.disposed || this.context !== context) return false;
      this.backgroundBuffer = buffer; this.backgroundLoop(); return true;
    }).catch(() => { if (this.context === context) this.backgroundLoad = null; return false; });
    return this.backgroundLoad;
  }
  setEffectsEnabled(value) { this.effectsEnabled = !!value; if (!this.effectsEnabled) this.stopNodes('effect'); }
  cue(name) { if (this.effectsEnabled && this.bank[name]) return this.playSample(name, { volume: this.bank[name].gain ?? 1, group: 'effect' }); return false; }
}
