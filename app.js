const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const KNOB_MIN = -135;
const KNOB_MAX = 135;

function getInitialKnobAngle(label) {
  switch (label) {
    case "Volume":
      return KNOB_MAX;
    case "Gain":
      return 0;
    case "Filter":
      return -30;
    default:
      return 0;
  }
}

function getKnobStoreKey(label) {
  switch (label) {
    case "Volume":
      return "volume";
    case "Gain":
      return "gain";
    case "Filter":
      return "filter";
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
      knobs: ["Volume", "Gain", "Filter"],
    };
  });

  Alpine.data("audio", () => {
    let audioContext, audio, gainNode;

    return {
      switch1: false,
      switch2: false,
      switch3: false,
      switch4: false,
      switch5: false,

      init() {
        Alpine.effect(() => {
          const { volume } = Alpine.store("audio-controls");
          if (!audioContext) return;

          gainNode.gain.setTargetAtTime(volume, audioContext.currentTime, 0.02);
        });
      },

      toggleAudio() {
        if (!audioContext) {
          audioContext = new AudioContext();
          audio = new Audio("sounds/cc-soos-nes-full.mp3");
          audio.loop = true;
          gainNode = audioContext.createGain();

          const source = audioContext
            .createMediaElementSource(audio)
            .connect(gainNode);

          source.connect(audioContext.destination);

          const s = Alpine.store("audio-controls");
          gainNode.gain.value = s.volume;
        }

        if (audio.paused) {
          this.switch1 = true;
          audio.play();
        } else {
          this.switch1 = false;
          audio.pause();
        }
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
