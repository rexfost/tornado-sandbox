import { LIMITS, PRESETS } from "./config.js";

const SLIDER_LABELS = {
  radius: "Radius",
  wind: "Wind speed",
  strength: "Strength",
  height: "Height",
  moveSpeed: "Move speed",
  turbulence: "Turbulence",
};

function fmt(key, value) {
  const lim = LIMITS[key];
  const num = Number(value.toFixed(2));
  return lim.unit ? `${num} ${lim.unit}` : `${num}`;
}

export function createUI({ tuning, actions }) {
  const body = document.getElementById("panel-body");
  const sliders = {};

  // ── HUD ───────────────────────────────────────────────
  const hud = document.getElementById("hud");
  const ratingEl = document.getElementById("rating");
  const stats = {};
  for (const [id, label] of [
    ["wind", "wind"],
    ["destroyed", "pieces destroyed"],
    ["debris", "bodies"],
    ["fps", "fps"],
  ]) {
    const el = document.createElement("div");
    el.className = "stat";
    const strong = document.createElement("strong");
    strong.textContent = "0";
    const span = document.createElement("span");
    span.textContent = label;
    el.append(strong, span);
    hud.appendChild(el);
    stats[id] = strong;
  }

  function setStats({ wind, destroyed, debris, fps, rating }) {
    stats.wind.textContent = `${Math.round(wind)} m/s`;
    stats.destroyed.textContent = destroyed;
    stats.debris.textContent = debris;
    stats.fps.textContent = fps;
    if (rating) ratingEl.textContent = rating;
  }

  function section(title) {
    const el = document.createElement("section");
    el.className = "group";
    const h = document.createElement("h2");
    h.textContent = title;
    el.appendChild(h);
    body.appendChild(el);
    return el;
  }

  function addSlider(parent, key) {
    const lim = LIMITS[key];
    const row = document.createElement("label");
    row.className = "row";

    const head = document.createElement("span");
    head.className = "row-head";
    const name = document.createElement("span");
    name.textContent = SLIDER_LABELS[key];
    const value = document.createElement("em");
    value.textContent = fmt(key, tuning[key]);
    head.append(name, value);

    const input = document.createElement("input");
    input.type = "range";
    input.min = lim.min;
    input.max = lim.max;
    input.step = lim.step;
    input.value = tuning[key];
    input.addEventListener("input", () => {
      tuning[key] = Number(input.value);
      value.textContent = fmt(key, tuning[key]);
      setActivePreset(null);
      actions.onTuning?.(key, tuning[key]);
    });

    row.append(head, input);
    parent.appendChild(row);
    sliders[key] = { input, value };
  }

  // ── Vortex ────────────────────────────────────────────
  const vortex = section("Vortex");

  const presetRow = document.createElement("div");
  presetRow.className = "presets";
  const presetButtons = {};
  for (const [key, preset] of Object.entries(PRESETS)) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = preset.label;
    b.title = `${preset.name} — ${preset.wind} m/s`;
    b.addEventListener("click", () => actions.onPreset?.(key));
    presetRow.appendChild(b);
    presetButtons[key] = b;
  }
  vortex.appendChild(presetRow);

  function setActivePreset(name) {
    for (const key in presetButtons) {
      presetButtons[key].classList.toggle("on", key === name);
    }
  }
  setActivePreset("ef2");

  for (const key of ["radius", "wind", "strength", "height", "moveSpeed", "turbulence"]) {
    addSlider(vortex, key);
  }

  // ── World ─────────────────────────────────────────────
  const world = section("World");
  const btnRow = document.createElement("div");
  btnRow.className = "buttons";
  const buttons = {};

  function addButton(id, label, fn, cls = "") {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    if (cls) b.className = cls;
    b.addEventListener("click", fn);
    btnRow.appendChild(b);
    buttons[id] = b;
  }

  addButton("debris", "Drop debris", () => actions.onSpawnDebris?.());
  addButton("house", "Build house", () => actions.onSpawnHouse?.());
  addButton("clear", "Clear loose", () => actions.onClearDebris?.());
  addButton("reset", "Reset", () => actions.onReset?.(), "accent");
  addButton("pause", "Pause", () => actions.onTogglePause?.(!paused));
  world.appendChild(btnRow);

  let paused = false;
  function setPaused(value) {
    paused = value;
    buttons.pause.textContent = value ? "Resume" : "Pause";
    buttons.pause.classList.toggle("on", value);
  }

  const checks = {};

  function addCheck(parent, label, checked, fn) {
    const row = document.createElement("label");
    row.className = "check";
    const span = document.createElement("span");
    span.textContent = label;
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = checked;
    input.addEventListener("change", () => fn(input.checked));
    row.append(span, input);
    parent.appendChild(row);
    return input;
  }

  checks.follow = addCheck(world, "Follow camera", true, (v) => actions.onToggleFollow?.(v));
  checks.wander = addCheck(world, "Auto wander", true, (v) => actions.onToggleWander?.(v));
  checks.sound = addCheck(world, "Wind audio", false, (v) => actions.onToggleSound?.(v));

  function refresh() {
    for (const key in sliders) {
      sliders[key].input.value = tuning[key];
      sliders[key].value.textContent = fmt(key, tuning[key]);
    }
  }

  return { refresh, setActivePreset, setPaused, setStats, buttons, sliders };
}
