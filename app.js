const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const KNOB_MIN = -135;
const KNOB_MAX = 135;

function getInitialKnobAngle(label) {
  switch (label) {
    case "Volume":
      return KNOB_MAX;
    case "ctrl2":
      return 0;
    case "ctrl3":
      return -30;
    default:
      return 0;
  }
}

function getKnobStoreKey(label) {
  switch (label) {
    case "Volume":
      return "volume";
    case "ctrl2":
      return "ctrl2";
    case "ctrl3":
      return "ctrl3";
    default:
      return label.toLowerCase();
  }
}

document.addEventListener("alpine:init", () => {
  // shared state
  Alpine.store("audio-controls", {
    volume: 1.0,
  });

  Alpine.data("knob", (label = "Knob") => ({
    label,
    angle: getInitialKnobAngle(label),
    step: 10,
    dragging: false,
    pointerAngle: 0,

    center(e) {
      const rect = e.currentTarget.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    },

    start(e) {
      const c = this.center(e);
      this.dragging = true;
      this.pointerAngle = Math.atan2(e.clientY - c.y, e.clientX - c.x);
      e.currentTarget.setPointerCapture(e.pointerId);
    },

    move(e) {
      if (!this.dragging) return;
      const c = this.center(e);
      const a = Math.atan2(e.clientY - c.y, e.clientX - c.x);
      let delta = a - this.pointerAngle;
      if (delta > Math.PI) delta -= 2 * Math.PI;
      if (delta < -Math.PI) delta += 2 * Math.PI;

      const raw = this.angle + (delta * 180) / Math.PI;
      this.setAngle(raw);
      this.pointerAngle = a;
    },

    end() {
      this.dragging = false;
    },

    turn(delta) {
      const raw = this.angle + delta;
      this.setAngle(raw);
    },

    setAngle(raw) {
      const newAngle = Math.max(
        -135,
        Math.min(135, Math.round(raw / this.step) * this.step),
      );

      if (newAngle !== this.angle) {
        this.angle = newAngle;

        // plays tick sound
        this.$dispatch("knob-change", { angle: this.angle });

        // set a 0..1 value in the store
        const value = (this.angle + 135) / 270;
        const key = getKnobStoreKey(this.label);
        Alpine.store("audio-controls")[key] = value;
      }
    },
  }));

  // mostly just handles routing right now
  Alpine.data("controlGrid", () => {
    return {
      page: location.hash.slice(1) === "" ? "home" : location.hash.slice(1),
      knobs: ["Volume", "ctrl2", "ctrl3"],
    };
  });

  Alpine.data("audio", () => {
    const files = [
      "sounds/soos-drums.mp3",
      "sounds/soos-synth-1.mp3",
      "sounds/soos-synth-2.mp3",
      "sounds/soos-bass.mp3",
    ];

    let audioContext, buffers, masterGain, gains, sources;

    return {
      switches: [false, true, true, true, true],

      init() {
        Alpine.effect(() => {
          const { volume } = Alpine.store("audio-controls");
          if (!audioContext) return;

          masterGain.gain.setTargetAtTime(
            volume,
            audioContext.currentTime,
            0.02,
          );
        });
      },

      async initAudio() {
        if (!audioContext) {
          audioContext = new AudioContext();

          buffers = await Promise.all(
            files.map(async (f) =>
              audioContext.decodeAudioData(
                await (await fetch(f)).arrayBuffer(),
              ),
            ),
          );

          masterGain = audioContext.createGain();
          masterGain.connect(audioContext.destination);

          gains = buffers.map(() => {
            const g = audioContext.createGain();
            g.connect(masterGain);
            return g;
          });

          sources = buffers.map((buf, i) => {
            const src = audioContext.createBufferSource();
            src.buffer = buf;
            src.loop = true;
            src.connect(gains[i]);
            return src;
          });

          const s = Alpine.store("audio-controls");
          masterGain.gain.value = s.volume;
        }
      },

      async toggleAudio() {
        if (this.switches[0] === false) {
          // play
          this.switches[0] = true;

          await this.initAudio();

          if (audioContext.state === "suspended") {
            await audioContext.resume();
          } else {
            const t = audioContext.currentTime + 0.1;
            sources.forEach((src) => {
              src.start(t);
            });
          }
        } else {
          // pause
          this.switches[0] = false;
          audioContext.suspend();
        }
      },

      async toggleTrack(i) {
        this.switches[i] = !this.switches[i];

        const muted = !this.switches[i];

        gains[i - 1].gain.setTargetAtTime(
          muted ? 0 : 1,
          audioContext.currentTime,
          0.01,
        );
      },
    };
  });

  // start with stills, then switch to animated once loaded
  Alpine.directive("animated", (el, { expression }, { evaluate, cleanup }) => {
    const staticSrc = el.src;
    const animatedSrc = evaluate(expression);

    const update = () => {
      if (reduceMotion.matches) {
        el.src = staticSrc;
        return;
      }
      const img = new Image();
      img.onload = () => {
        if (!reduceMotion.matches) el.src = animatedSrc;
      };
      img.src = animatedSrc;
    };

    update();
    reduceMotion.addEventListener("change", update);
    cleanup(() => reduceMotion.removeEventListener("change", update));
  });
});
