document.addEventListener("alpine:init", () => {
  Alpine.data("controlGrid", () => ({
    rocket: false,
    sensors: false,
    surface: false,
    display: true,
    page: location.hash.slice(1) === "" ? "home" : location.hash.slice(1),
    knobAngle: 0,
    knobStep: 5,
    knobDragging: false,
    knobPointerAngle: 0,

    knobCenter(e) {
      const rect = e.currentTarget.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    },

    startKnob(e) {
      const c = this.knobCenter(e);
      this.knobDragging = true;
      this.knobPointerAngle = Math.atan2(e.clientY - c.y, e.clientX - c.x);
      e.currentTarget.setPointerCapture(e.pointerId);
    },

    moveKnob(e) {
      if (!this.knobDragging) return;
      const c = this.knobCenter(e);
      const a = Math.atan2(e.clientY - c.y, e.clientX - c.x);
      let delta = a - this.knobPointerAngle;
      if (delta > Math.PI) delta -= 2 * Math.PI;
      if (delta < -Math.PI) delta += 2 * Math.PI;
      const raw = this.knobAngle + (delta * 180) / Math.PI;
      this.knobAngle = Math.max(
        -135,
        Math.min(135, Math.round(raw / this.knobStep) * this.knobStep),
      );
      this.knobPointerAngle = a;
    },

    endKnob() {
      this.knobDragging = false;
    },

    turnKnob(delta) {
      const raw = this.knobAngle + delta;
      this.knobAngle = Math.max(
        -135,
        Math.min(135, Math.round(raw / this.knobStep) * this.knobStep),
      );
    },
  }));
});
