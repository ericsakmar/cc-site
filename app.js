const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

// same width that turns on phone.css
const phone = window.matchMedia("(max-width: 999px)");

const KNOB_MIN = -135;
const KNOB_MAX = 135;

function getInitialKnobAngle(label) {
  switch (label) {
    case "Vol":
      return KNOB_MAX;
    case "Filt":
      return 0;
    case "Wave":
      return KNOB_MIN;
    default:
      return 0;
  }
}

function getKnobStoreKey(label) {
  switch (label) {
    case "Vol":
      return "volume";
    case "Filt":
      return "filter";
    case "Wave":
      return "wave";
    default:
      return label.toLowerCase();
  }
}

document.addEventListener("alpine:init", () => {
  // shared state
  Alpine.store("audio-controls", {
    volume: 1.0,
    filter: 0.5,
    wave: 0.0,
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
      musicSection: "wave-sequence",
      musicTabs: [
        { id: "wave-sequence", label: "Wave Sequence" },
        { id: "physical-medium", label: "Physical Medium" },
        { id: "live-from-double-round", label: "Live from Double Round" },
      ],
      knobs: ["Vol", "Filt", "Wave"],
      navStuck: false,

      init() {
        // links straight to a page, like /#shows
        if (phone.matches && this.page !== "home") {
          this.$nextTick(() => this.scrollToPage("instant"));
        }
      },

      changePage() {
        this.page = location.hash.slice(1) || "home";
        if (phone.matches) this.scrollToPage();
      },

      // on phones the pages are stacked up, so the buttons scroll to them
      scrollToPage(behavior = "auto") {
        if (this.page === "home") {
          window.scrollTo({ top: 0, behavior });
        } else {
          document
            .querySelector(`[data-page="${this.page}"]`)
            ?.scrollIntoView({ behavior });
        }
      },

      // and scrolling lights up the button for whatever you're looking at
      followScroll() {
        const screens = [...document.querySelectorAll("[data-page]")];

        // laptops only show one at a time, so there's nothing to follow
        if (screens.some((s) => !s.offsetParent)) return;

        this.navStuck = this.$refs.nav.getBoundingClientRect().top <= 0;

        for (const screen of screens) {
          const { top } = screen.getBoundingClientRect();
          if (screen.dataset.page === "home" || top < window.innerHeight * 0.4) {
            this.page = screen.dataset.page;
          }
        }
      },
    };
  });

  // https://developers.google.com/youtube/iframe_api_reference
  Alpine.data("videoPlayer", () => {
    const videos = [
      { id: "HUsFzNKJziw", label: "Double Round" },
      { id: "DMfvvahTlcY", label: "Live at Bottlerocket" },
    ];

    // kept out of the returned object so alpine doesn't wrap it in a proxy
    let player, timer;
    let cueing = false;
    let playWhenCued = false;

    return {
      videos,
      video: videos[0],
      ready: false,
      playing: false,
      scrubbing: false,
      time: 0,
      duration: 0,

      init() {
        // changing pages hides it on laptops, on phones you scroll past it
        new IntersectionObserver((entries) => {
          if (entries.at(-1).isIntersecting) {
            this.loadPlayer();
          } else {
            this.pause();
          }
        }).observe(this.$el);

        Alpine.effect(() => {
          const { volume } = Alpine.store("audio-controls");
          if (this.ready) player.setVolume(volume * 100);
        });
      },

      // waits for the first time you see it
      loadPlayer() {
        if (player) return;

        const create = () => {
          player = new YT.Player(this.$refs.player, {
            events: {
              onReady: () => {
                this.ready = true;
                this.duration = player.getDuration();
                // in case the tab changed while loading
                if (this.video !== this.videos[0]) this.select(this.video);
              },
              onStateChange: (e) => this.onStateChange(e.data),
            },
          });
        };

        if (window.YT?.Player) {
          create();
        } else if (!window.onYouTubeIframeAPIReady) {
          window.onYouTubeIframeAPIReady = create;
          const script = document.createElement("script");
          script.src = "https://www.youtube.com/iframe_api";
          document.head.append(script);
        }
      },

      onStateChange(state) {
        const { PLAYING, BUFFERING, CUED } = YT.PlayerState;

        if (state === CUED) {
          cueing = false;
          if (playWhenCued) player.playVideo();
          playWhenCued = false;
        }

        // buffering happens mid-play, so leave the button alone
        if (state !== BUFFERING) this.playing = state === PLAYING;

        clearInterval(timer);
        this.tick();

        if (state === PLAYING) {
          timer = setInterval(() => this.tick(), 250);
          this.$dispatch("video-play"); // turns off the radio
        }
      },

      tick() {
        this.duration = player.getDuration() || 0;
        if (!this.scrubbing) this.time = player.getCurrentTime() || 0;
      },

      select(video) {
        clearInterval(timer);
        this.video = video;
        this.playing = false;
        this.time = 0;
        this.duration = 0;
        if (this.ready) {
          cueing = true;
          playWhenCued = false;
          player.cueVideoById(video.id);
        }
      },

      toggle() {
        if (this.playing) {
          this.pause();
        } else if (cueing) {
          // youtube ignores playVideo until it's done cueing
          playWhenCued = true;
        } else {
          player.playVideo();
        }
      },

      pause() {
        if (!this.ready) return;
        playWhenCued = false;
        // don't wait for youtube to report back, it can lag while buffering
        this.playing = false;
        player.pauseVideo();
      },

      // while dragging, just move the bar
      scrub(seconds) {
        this.scrubbing = true;
        this.time = Number(seconds);
      },

      seek(seconds) {
        this.scrubbing = false;
        this.time = Number(seconds);
        player.seekTo(this.time, true);
      },

      formatTime(seconds) {
        const s = Math.floor(seconds);
        const pad = (n) => String(n).padStart(2, "0");
        const h = Math.floor(s / 3600);
        const m = Math.floor(s / 60) % 60;
        return h
          ? `${h}:${pad(m)}:${pad(s % 60)}`
          : `${m}:${pad(s % 60)}`;
      },
    };
  });

  Alpine.data("audio", () => {
    const files = [
      "sounds/soos-drums.mp3",
      "sounds/soos-synth-1.mp3",
      "sounds/soos-synth-2.mp3",
      "sounds/soos-bass.mp3",
    ];

    let audioContext,
      buffers,
      masterGain,
      gains,
      sources,
      lowPassFilter,
      djHighPass;

    // for the WAVE
    let tapeDry,
      tapeWet,
      tapeShaper,
      wobbleDelay,
      wowDepth,
      flutterDepth,
      tapeTone;

    return {
      switches: [false, true, true, true, true],

      init() {
        Alpine.effect(() => {
          const { volume, filter, wave } = Alpine.store("audio-controls");
          if (!audioContext) return;

          masterGain.gain.setTargetAtTime(
            volume,
            audioContext.currentTime,
            0.02,
          );

          this.setFilter(filter);
          this.setTape(wave);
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

          lowPassFilter = audioContext.createBiquadFilter();
          lowPassFilter.type = "lowpass";
          lowPassFilter.Q.value = 0.7; // flat, no resonant peak

          djHighPass = audioContext.createBiquadFilter();
          djHighPass.type = "highpass";
          djHighPass.Q.value = 0.7;

          // WAVE effect = tape saturation + wow/flutter + lowpass
          tapeDry = audioContext.createGain();
          tapeWet = audioContext.createGain();
          tapeShaper = audioContext.createWaveShaper();
          tapeShaper.curve = this.makeTapeCurve(8);
          tapeShaper.oversample = "none";

          masterGain.connect(tapeDry);
          masterGain.connect(tapeShaper);
          tapeShaper.connect(tapeWet);

          wobbleDelay = audioContext.createDelay(0.05);
          wobbleDelay.delayTime.value = 0.01;

          const wow = audioContext.createOscillator();
          wow.frequency.value = 0.5;
          wowDepth = audioContext.createGain();
          wow.connect(wowDepth).connect(wobbleDelay.delayTime);

          const flutter = audioContext.createOscillator();
          flutter.frequency.value = 6.5;
          flutterDepth = audioContext.createGain();
          flutter.connect(flutterDepth).connect(wobbleDelay.delayTime);

          wow.start();
          flutter.start();

          tapeDry.connect(wobbleDelay);
          tapeWet.connect(wobbleDelay);

          tapeTone = audioContext.createBiquadFilter();
          tapeTone.type = "lowpass";
          tapeTone.Q.value = 0.5;

          wobbleDelay.connect(tapeTone);
          tapeTone.connect(lowPassFilter);
          lowPassFilter.connect(djHighPass);
          djHighPass.connect(audioContext.destination);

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
          this.setFilter(s.filter);
          this.setTape(s.wave);
        }
      },

      async toggleAudio() {
        if (this.switches[0] === false) {
          // play
          this.switches[0] = true;
          this.$dispatch("radio-play"); // pauses the video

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

      makeTapeCurve(k) {
        const n = 2048;
        const curve = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const x = (i / (n - 1)) * 2 - 1;
          curve[i] = Math.tanh(k * x);
        }
        return curve;
      },

      setTape(t) {
        if (!audioContext) return;
        const now = audioContext.currentTime;
        const smooth = (param, v) => param.setTargetAtTime(v, now, 0.03);

        smooth(tapeDry.gain, (1 - t) * (1 - t));
        smooth(tapeWet.gain, t * 0.25);
        smooth(wowDepth.gain, t * 0.007);
        smooth(flutterDepth.gain, t * 0.0006);
        smooth(tapeTone.frequency, 20000 * Math.pow(2000 / 20000, t));
      },

      setFilter(pos) {
        // pos from 0 to 1; 0.5 = both filters wide open
        if (!audioContext) return;
        const now = audioContext.currentTime;

        const lp = pos < 0.5 ? 60 * Math.pow(20000 / 60, pos * 2) : 20000;
        const hp = pos > 0.5 ? 20 * Math.pow(8000 / 20, (pos - 0.5) * 2) : 20;

        lowPassFilter.frequency.setTargetAtTime(lp, now, 0.02);
        djHighPass.frequency.setTargetAtTime(hp, now, 0.02);
      },
    };
  });

  // start with stills, then switch to animated once loaded
  Alpine.directive("animated", (el, { expression }, { evaluate, cleanup }) => {
    const staticSrc = el.src;
    const animatedSrc = evaluate(expression);

    const update = () => {
      // phones don't have the gauge or wires, so skip those downloads
      const hidden = getComputedStyle(el.parentElement).display === "none";

      if (reduceMotion.matches || hidden) {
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
    phone.addEventListener("change", update);
    cleanup(() => {
      reduceMotion.removeEventListener("change", update);
      phone.removeEventListener("change", update);
    });
  });
});
