const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function getInitialKnobAngle(label) {
  switch (label) {
    case "Volume":
      return 60;
    case "Gain":
      return 0;
    case "Filter":
      return -30;
    default:
      return 0;
  }
}

document.addEventListener("alpine:init", () => {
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

      const newAngle = Math.max(
        -135,
        Math.min(135, Math.round(raw / this.step) * this.step),
      );

      if (newAngle !== this.angle) {
        e.target.dispatchEvent(
          new CustomEvent("knob-change", { detail: this.angle }),
        );
      }

      this.angle = newAngle;
      this.pointerAngle = a;
    },

    end() {
      this.dragging = false;
    },

    turn(delta) {
      const raw = this.angle + delta;
      this.angle = Math.max(
        -135,
        Math.min(135, Math.round(raw / this.step) * this.step),
      );
    },
  }));

  Alpine.data("controlGrid", () => ({
    rocket: false,
    sensors: false,
    surface: false,
    display: true,

    switch1: false,
    switch2: false,
    switch3: false,
    switch4: false,
    switch5: false,
    page: location.hash.slice(1) === "" ? "home" : location.hash.slice(1),
    knobs: ["Volume", "Gain", "Filter"],
  }));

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
