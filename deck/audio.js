import { audioSettings, createRadio } from "./radio.js";
import { streetAudio } from "./street-audio.js";
import { flightMix } from "./flight-audio.js";

export function createAudio(button, signal) {
  let audio,
    master,
    output,
    motor,
    exhaust,
    whine,
    harmonics,
    tyrePitch,
    metal,
    shatter,
    intake,
    bass,
    engine,
    road,
    tyres,
    shoe,
    grit,
    rain,
    passing,
    ambience,
    pan,
    rumble,
    bump,
    hum,
    electric,
    rolling,
    lastImpact = 0;
  const settings = audioSettings();
  const radio = createRadio(button.closest(".road-view"), signal, settings, enable, horn);
  let paused = false;
  let current,
    previous,
    cabin,
    lastShift = -1,
    nextFoot = 0,
    left = false,
    lastHorn = -1;
  const inCar = (p) => p && !p.walking && p.verticalSpeed === undefined && !p.kind;

  function init() {
    audio = new AudioContext();
    // keep safari's session in playback mode during a drive.
    const session = navigator.audioSession;
    if (session) {
      const original = session.type;
      try {
        session.type = "playback";
        signal.addEventListener("abort", () => {
          session.type = original;
        });
      } catch {}
    }
    master = audio.createGain();
    master.gain.value = 0;
    const limiter = audio.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 5;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;
    master.connect(limiter).connect(audio.destination);
    output = audio.createGain();
    output.gain.value = 0;
    output.connect(master);
    ambience = streetAudio(audio, output, signal);
    radio.connect(audio, master);
    audio.addEventListener("statechange", reflect, { signal });
    const gain = (target = output) => {
      const node = audio.createGain();
      node.gain.value = 0;
      node.connect(target);
      return node;
    };
    const filter = (type, frequency, target) => {
      const node = audio.createBiquadFilter();
      node.type = type;
      node.frequency.value = frequency;
      node.connect(target);
      return node;
    };
    engine = gain();
    exhaust = filter("lowpass", 360, engine);
    function oscillator(type, target = exhaust) {
      const source = audio.createOscillator();
      source.type = type;
      source.connect(target);
      source.start();
      return source;
    }
    motor = oscillator("triangle");
    bass = oscillator("sine");
    harmonics = gain(exhaust);
    whine = oscillator("triangle", harmonics);
    const firing = audio.createPeriodicWave(
      new Float32Array(9),
      Float32Array.from([0, 0.92, 0.24, 0.16, 0.08, 0.12, 0.06, 0.04, 0.02]),
    );
    motor.setPeriodicWave(firing);
    const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const noise = audio.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    function noiseBand(type, hz, q, target = output) {
      const volume = gain(target);
      const band = filter(type, hz, volume);
      band.Q.value = q;
      noise.connect(band);
      return volume.gain;
    }
    road = noiseBand("lowpass", 620, 0.5);
    const tyreVolume = gain();
    const tyreBand = filter("bandpass", 1440, tyreVolume);
    tyreBand.Q.value = 7;
    noise.connect(tyreBand);
    tyres = tyreVolume.gain;
    tyrePitch = tyreBand.frequency;
    bump = noiseBand("lowpass", 195, 1.6);
    metal = noiseBand("bandpass", 1720, 2.4);
    shatter = noiseBand("highpass", 3600, 0.8);
    intake = noiseBand("bandpass", 430, 1);
    rolling = noiseBand("bandpass", 730, 1.4);
    shoe = noiseBand("bandpass", 245, 1.1);
    grit = noiseBand("highpass", 1700, 0.65);
    rain = noiseBand("bandpass", 3500, 0.58);
    rumble = noiseBand("lowpass", 305, 0.75);
    pan = audio.createStereoPanner();
    pan.connect(output);
    passing = noiseBand("bandpass", 805, 0.84, pan);
    hum = gain();
    electric = audio.createOscillator();
    electric.type = "triangle";
    electric.connect(hum);
    electric.start();
    noise.start();
  }
  // one panned wash follows the closest moving traffic, even outside the camera frustum.
  let nextStreet = 0;
  function street(eye, fleet, people, camera, sky, hour, inside) {
    if (
      !settings.enabled ||
      !settings.effects ||
      !audio ||
      paused ||
      document.hidden ||
      audio.currentTime < nextStreet
    )
      return;
    const now = audio.currentTime;
    nextStreet = now + 0.05;
    let weight = 0,
      balance = 0;
    const axis = camera.matrixWorld.elements;
    for (const car of fleet) {
      const dx = car.x - eye.x,
        dz = car.z - eye.z;
      const d2 = dx * dx + dz * dz + ((car.roadY ?? 0) - (eye.roadY ?? 0)) ** 2;
      if (d2 > 55 * 55 || !car.speed) continue;
      const level = Math.min(1.5, car.speed / 12) / (1 + d2 / 64);
      weight += level;
      balance += (level * (dx * axis[0] + dz * axis[2])) / Math.sqrt(1 + d2);
    }
    const wet = sky === "rain";
    const exposure = inside ? 0.42 : 1;
    ambience.update(eye, people, axis, hour, inside, weight, sky === "snow");
    pan.pan.setTargetAtTime((0.9 * balance) / (weight + 0.01), now, 0.06);
    passing.setTargetAtTime(exposure * Math.min(1.3, weight) * (wet ? 0.16 : 0.11), now, 0.08);
    rumble.setTargetAtTime(exposure * (0.018 + Math.min(1, weight) * 0.075), now, 0.18);
    rain.setTargetAtTime(wet ? exposure * 0.043 : 0, now, 0.35);
  }
  function leaveStreet() {
    if (!audio) return;
    ambience.leave();
    for (const level of [rain, rumble, passing, rolling, hum.gain]) {
      level.setTargetAtTime(0, audio.currentTime, 0.06);
    }
  }
  function pulse(param, level, duration) {
    const now = audio.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(0.0001, now);
    param.linearRampToValueAtTime(level, now + 0.008);
    param.exponentialRampToValueAtTime(0.0001, now + duration);
  }
  function motion(p, now, speed) {
    if (previous && previous.verticalSpeed === undefined && previous.walking !== p.walking) {
      pulse(shoe, 0.86, 0.18);
      pulse(grit, 0.066, 0.08);
      tone(99, 0.09, now + 0.06, 0.24, "triangle");
      tone(380, 0.026, now + 0.06, 0.1);
    } else if (p.walking && speed > 0.35 && now >= nextFoot) {
      left = !left;
      nextFoot = now + Math.max(0.24, Math.min(0.52, 0.82 / speed));
      pulse(shoe, left ? 0.23 : 0.19, 0.13);
      pulse(grit, left ? 0.023 : 0.019, 0.17);
      tone(left ? 94 : 87, 0.032, now, 0.12);
    } else if (inCar(previous) && previous.gear > 0 && p.gear > 0 && previous.gear !== p.gear && speed > 3) {
      if (p.gear > previous.gear) lastShift = now;
      pulse(shoe, 0.3, 0.11);
      tone(83, 0.054, now, 0.16, "triangle");
    }
    previous = p;
  }
  function flightView(view) {
    if (view === cabin) return;
    cabin = view;
    // the camera can change even while the plane is parked and its pose is idle.
    if (current?.verticalSpeed !== undefined) update(current);
  }
  function fly(p, before, now) {
    const mix = flightMix(p, cabin, before);
    harmonics.gain.setTargetAtTime(1, now, 0.05);
    motor.frequency.setTargetAtTime(mix.pitch, now, 0.16);
    bass.frequency.setTargetAtTime(mix.pitch * 0.5, now, 0.18);
    whine.frequency.setTargetAtTime(mix.pitch * (p.jet ? 4.04 : 2.012), now, 0.12);
    exhaust.frequency.setTargetAtTime(mix.cutoff, now, 0.18);
    engine.gain.setTargetAtTime(mix.engine, now, 0.13);
    road.setTargetAtTime(mix.wind, now, 0.2);
    intake.setTargetAtTime(mix.intake, now, 0.1);
    rumble.setTargetAtTime(mix.rumble, now, 0.06);
    if (p.state !== 4) tyres.setTargetAtTime(0, now, 0.05);

    if (mix.touchdown !== null) {
      const sink = mix.touchdown;
      pulse(bump, 0.4 + 0.8 * sink, 0.24);
      tone(76, 0.028 + 0.055 * sink, now, 0.21);
      tyrePitch.setValueAtTime(850, now);
      tyrePitch.exponentialRampToValueAtTime(1540, now + 0.15);
      pulse(tyres, (0.24 + 0.23 * sink) * mix.exposure, 0.19);
    } else if (mix.liftoff) {
      pulse(shoe, 0.23, 0.13);
    } else if (mix.gearMoved) {
      pulse(shoe, 0.38, 0.29);
      pulse(metal, 0.091 * mix.exposure, 0.12);
    }
  }
  function update(p, relocated = false) {
    if (!p) return;
    const before = current;
    if ((before?.verticalSpeed !== undefined || before?.kind) && p.verticalSpeed === undefined && !p.kind) {
      cabin = undefined;
      if (audio) rumble.setTargetAtTime(0, audio.currentTime, 0.06);
    }
    if (audio && before?.state === 4 && p.state !== 4) {
      tyres.cancelScheduledValues(audio.currentTime);
      tyrePitch.cancelScheduledValues(audio.currentTime);
      tyres.setTargetAtTime(0, audio.currentTime, 0.03);
    }
    const changed = inCar(current) !== inCar(p);
    if (p.room !== current?.room || (p.verticalSpeed !== undefined && current?.verticalSpeed === undefined)) {
      leaveStreet();
    }
    current = p;
    if (changed) {
      if (!inCar(p)) radio.close();
      if (audio) syncRadio();
    }
    if (!audio || !settings.enabled || paused || document.hidden) return;
    const now = audio.currentTime;
    if (p.kind) {
      // reuse the engine and noise bands so leaving the harbour leaves no audio graph behind.
      previous = null;
      const ferry = p.kind === "ferry";
      const power = p.throttle * 0.58 + p.pace * 0.42;
      const pitch = ferry ? 42 + power * 27 : 69 + power * 202;
      const wash = p.pace * (1 + Math.abs(p.steer) * 0.32 + Math.sin(p.time * 4) * 0.13);
      motor.frequency.setTargetAtTime(pitch, now, 0.08);
      bass.frequency.setTargetAtTime(pitch * 0.5, now, 0.08);
      whine.frequency.setTargetAtTime(pitch * (ferry ? 1.02 : 2.04), now, 0.09);
      harmonics.gain.setTargetAtTime(ferry ? 0.63 : 0.28, now, 0.1);
      exhaust.frequency.setTargetAtTime(ferry ? 156 : 210 + power * 664, now, 0.12);
      engine.gain.setTargetAtTime((ferry ? 0.026 : 0.011) + power * 0.028, now, 0.1);
      road.setTargetAtTime(0.033 + wash * 0.21, now, 0.1);
      intake.setTargetAtTime(wash * 0.15, now, 0.1);
      rumble.setTargetAtTime(ferry ? 0.12 + power * 0.14 : 0.03, now, 0.1);
      tyres.setTargetAtTime(0, now, 0.04);
      return;
    }
    if (p.verticalSpeed !== undefined) {
      previous = p;
      lastImpact = 0;
      return fly(p, relocated ? null : before, now);
    }
    const speed = Math.abs(p.speed);
    motion(p, now, speed);
    // four-stroke firing rate and intake resonate differently in each cabin.
    const sport = p.vehicle === "gt",
      suv = p.vehicle === "trail";
    const pitch = Math.max(28, (p.rpm * (sport ? 8 : suv ? 4 : 6)) / 120);
    // unload the engine during an upshift and bring the higher harmonics back under power.
    const load = p.throttle * Math.min(1, 0.18 + (now - lastShift) * 6);
    const revs = Math.min(1, p.rpm / 7400);
    harmonics.gain.setTargetAtTime(0.19 + 0.36 * revs + 0.28 * load, now, 0.04);
    motor.frequency.setTargetAtTime(pitch, now, 0.034);
    bass.frequency.setTargetAtTime(pitch * 0.5, now, 0.04);
    whine.frequency.setTargetAtTime(pitch * (sport ? 1.498 : suv ? 2.007 : 0.991), now, 0.055);
    exhaust.frequency.setTargetAtTime(
      (suv ? 155 : 230) + pitch * 1.1 + load * (sport ? 585 : 410),
      now,
      0.058,
    );
    engine.gain.setTargetAtTime(p.walking ? 0 : 0.016 + 0.023 * load + (0.014 * p.rpm) / 7400, now, 0.065);
    intake.setTargetAtTime(p.walking ? 0 : load * (0.065 + 0.000016 * p.rpm), now, 0.06);
    const wet = p.sky === "rain", powder = p.sky === "snow";
    const scrub = Math.max(0, (p.slip - 0.12) / 0.88);
    const squeal = powder ? 0.07 : wet ? 0.23 : 0.5;
    road.setTargetAtTime(p.walking ? 0 : Math.min(0.24, speed * 0.008) * (wet ? 1.4 : powder ? 0.65 : 1), now, 0.15);
    tyrePitch.setTargetAtTime((powder ? 480 : wet ? 800 : 1050) + 520 * scrub + Math.min(230, speed * 7), now, 0.06);
    tyres.setTargetAtTime(!p.walking && speed > 2 ? scrub * squeal : 0, now, 0.045);
    if (p.impact > lastImpact + 0.12) {
      bump.cancelScheduledValues(now);
      bump.setValueAtTime(p.impact * 1.8, now);
      bump.exponentialRampToValueAtTime(0.001, now + 0.26);
    }
    lastImpact = p.impact;
  }
  function reflect() {
    const on = settings.enabled && audio?.state === "running";
    button.ariaPressed = String(on);
    button.title = on ? "Mute sound" : "Enable sound";
  }
  function syncRadio(retry = false) {
    radio.sync(inCar(current) && !paused && !document.hidden, retry);
  }
  function activate(pose = current) {
    if (!settings.enabled || paused || !window.AudioContext || document.hidden) {
      current = pose;
      return;
    }
    if (!audio) init();
    if (audio.state !== "running") audio.resume().catch(reflect);
    master.gain.setTargetAtTime(1, audio.currentTime, 0.02);
    output.gain.setTargetAtTime(1.8 * settings.effects ** 2, audio.currentTime, 0.025);
    update(pose);
    syncRadio(true);
    reflect();
  }
  function enable() {
    settings.enabled = true;
    settings.save();
    activate();
  }
  function toggle(pose) {
    current = pose;
    if (!settings.enabled || audio?.state !== "running") return enable();
    settings.enabled = false;
    settings.save();
    master.gain.setTargetAtTime(0, audio.currentTime, 0.012);
    previous = null;
    syncRadio();
    reflect();
  }
  function syncAudio() {
    if (!audio) return;
    if (paused || document.hidden) {
      syncRadio();
      audio.suspend().catch(() => {});
    } else if (settings.enabled) activate();
  }
  function setPaused(value) {
    paused = value;
    if (paused) radio.close();
    syncAudio();
  }
  reflect();
  document.addEventListener("visibilitychange", syncAudio, { signal });
  signal.addEventListener("abort", () => audio?.close());
  function tone(frequency, level, start, duration, kind = "sine") {
    const gain = audio.createGain();
    gain.connect(output);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    const source = audio.createOscillator();
    source.type = kind;
    source.frequency.value = frequency;
    source.connect(gain);
    source.start(start);
    source.stop(start + duration + 0.02);
  }
  function countdown(go) {
    if (!settings.enabled || !audio) return;
    tone(go ? 1050 : 525, 0.057, audio.currentTime, go ? 0.55 : 0.18);
  }
  function horn() {
    activate();
    if (!audio || !settings.enabled || !inCar(current) || audio.currentTime - lastHorn < 0.25) return;
    lastHorn = audio.currentTime;
    for (const hz of [405, 507]) {
      tone(hz, 0.15, lastHorn, 0.54, "sawtooth");
      tone(hz, 0.085, lastHorn + 0.075, 0.43, "square");
    }
  }
  function beep(finish) {
    if (!settings.enabled || !audio) return;
    const notes = finish ? [440, 554, 659, 880] : [680, 910];
    notes.forEach((note, i) => tone(note, 0.044, audio.currentTime + i * 0.085, 0.25));
  }
  function crash(p) {
    if (!settings.enabled || !audio) return;
    const now = audio.currentTime;
    const energy = Math.min(1, 0.25 + Math.abs(p.speed) * 0.044);
    for (const [param, level, length] of [
      [metal, 0.85, 0.33],
      [shatter, 0.2, 0.48],
      [bump, 1.8, 0.17],
    ]) {
      param.cancelScheduledValues(now);
      param.setValueAtTime(level * energy, now);
      param.exponentialRampToValueAtTime(0.0001, now + length);
    }
    for (const [i, hz] of [132, 289, 523, 1137].entries()) {
      tone(hz, (0.09 * energy) / (i + 1), now, 0.66, "triangle");
      tone(hz * 1.3, (0.042 * energy) / (i + 1), now + 0.32, 0.36);
    }
  }
  function bell(distance) {
    if (!settings.enabled || !audio) return;
    const gain = 0.046 / (1 + distance / 14);
    for (const delay of [0, 0.235]) {
      const at = audio.currentTime + delay;
      for (const [frequency, multiplier] of [
        [835, 1],
        [1247, 0.38],
        [1950, 0.26],
        [2917, 0.16],
      ]) {
        tone(frequency, gain * multiplier, at, 0.89);
      }
    }
  }
  function rail(speed, distance) {
    if (!audio || !settings.enabled) return;
    const now = audio.currentTime;
    const proximity = Math.max(0, 1 - distance / 105) ** 2;
    electric.frequency.setTargetAtTime(108 + speed * 23, now, 0.22);
    hum.gain.setTargetAtTime(proximity * (0.002 + speed * 0.0014), now, 0.13);
    rolling.setTargetAtTime(proximity * speed * 0.009, now, 0.16);
  }
  return {
    activate,
    update,
    flightView,
    toggle,
    crash,
    beep,
    countdown,
    bell,
    rail,
    street,
    leaveStreet,
    setPaused,
    radio,
    get effectsLevel() {
      return settings.enabled && !paused && audio?.state === "running" ? settings.effects : 0;
    },
  };
}
