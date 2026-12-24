/**
 * Sonido opcional: apagado hasta que alguien lo enciende. Las cuerdas y el rodillo
 * se generan al momento; el vals es el mismo del cortometraje.
 */

/** Re menor pentatónica: cualquier cuerda que se toque suena bien con las demás. */
const SCALE = [0, 3, 5, 7, 10];
const LOWEST = 146.83;

class Sound {
  on = false;
  private audio: AudioContext | null = null;
  private master: GainNode | null = null;
  private wood: GainNode | null = null;
  private readonly strings = new Map<number, AudioBuffer>();
  private readonly watchers = new Set<() => void>();

  watch(work: () => void) {
    this.watchers.add(work);
  }

  toggle() {
    this.on = !this.on;
    if (this.on) this.start();
    const { audio, master } = this;
    if (audio && master) {
      if (this.on) void audio.resume();
      master.gain.setTargetAtTime(this.on ? 0.8 : 0, audio.currentTime, 0.12);
      if (!this.on) window.setTimeout(() => !this.on && void audio.suspend(), 700);
    }
    for (const work of this.watchers) work();
    if (this.on) [0, 4, 7].forEach((note, i) => window.setTimeout(() => this.pluck(note, 0.5), i * 90));
  }

  private start() {
    if (this.audio) return;
    const audio = (this.audio = new AudioContext());
    this.master = audio.createGain();
    this.master.gain.value = 0;
    this.master.connect(audio.destination);

    // La madera sobre la mesa: ruido grave que sube con la velocidad del rodillo.
    const noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const samples = noise.getChannelData(0);
    let level = 0;
    for (let i = 0; i < samples.length; i++) samples[i] = (level = level * 0.985 + (Math.random() * 2 - 1) * 0.09);
    const source = new AudioBufferSourceNode(audio, { buffer: noise, loop: true });
    const filter = new BiquadFilterNode(audio, { type: "lowpass", frequency: 420, Q: 0.6 });
    this.wood = audio.createGain();
    this.wood.gain.value = 0;
    source.connect(filter).connect(this.wood).connect(this.master);
    source.start();
    void this.playWaltz();
  }

  private async playWaltz() {
    const { audio, master } = this;
    if (!audio || !master) return;
    try {
      const file = await (await fetch("/static/audio/vals.m4a")).arrayBuffer();
      const source = new AudioBufferSourceNode(audio, { buffer: await audio.decodeAudioData(file), loop: true });
      const quiet = new GainNode(audio, { gain: 0 });
      quiet.gain.setTargetAtTime(0.3, audio.currentTime, 1.4);
      source.connect(quiet).connect(master);
      source.start();
    } catch (error) {
      console.warn("Sin música de fondo:", error); // las cuerdas siguen sonando
    }
  }

  /** `speed` de 0 a 1. */
  roll(speed: number) {
    if (this.on && this.audio && this.wood) this.wood.gain.setTargetAtTime(speed * 0.55, this.audio.currentTime, 0.05);
  }

  /** Pulsa una cuerda, con el algoritmo de Karplus-Strong. */
  pluck(string: number, strength: number, pan = 0) {
    const { audio, master } = this;
    if (!this.on || !audio || !master) return;
    const note = ((string % 15) + 15) % 15;
    let buffer = this.strings.get(note);
    if (!buffer) this.strings.set(note, (buffer = this.string(audio, LOWEST * 2 ** ((SCALE[note % 5]! + 12 * Math.floor(note / 5)) / 12))));
    const source = new AudioBufferSourceNode(audio, { buffer });
    source.connect(new GainNode(audio, { gain: Math.min(0.6, strength) })).connect(new StereoPannerNode(audio, { pan })).connect(master);
    source.start();
  }

  private string(audio: AudioContext, pitch: number): AudioBuffer {
    const rate = audio.sampleRate;
    const loop = Float32Array.from({ length: Math.round(rate / pitch) }, () => Math.random() * 2 - 1);
    const buffer = audio.createBuffer(1, rate * 2, rate);
    const out = buffer.getChannelData(0);
    for (let i = 0; i < out.length; i++) {
      const at = i % loop.length;
      const value = loop[at]!;
      out[i] = value * Math.min(1, (out.length - i) / 4000) * 0.7;
      loop[at] = (value + loop[(at + 1) % loop.length]!) * 0.4975;
    }
    return buffer;
  }
}

export const sound = new Sound();
