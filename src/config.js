export const WORLD = {
  size: 400,
  half: 200,
  tornadoBounds: 120,
  maxBodies: 2400,
  gravity: -9.81,
};

export const DEFAULT_TUNING = {
  radius: 7,
  height: 42,
  wind: 34,
  strength: 1,
  moveSpeed: 4,
  turbulence: 0.8,
};

export const PRESETS = {
  ef0: { label: "EF0", name: "Light", radius: 3, height: 24, wind: 13, strength: 0.55, moveSpeed: 2.5, turbulence: 0.4 },
  ef1: { label: "EF1", name: "Moderate", radius: 4.5, height: 32, wind: 23, strength: 0.8, moveSpeed: 3.5, turbulence: 0.6 },
  ef2: { label: "EF2", name: "Significant", radius: 7, height: 42, wind: 34, strength: 1, moveSpeed: 4, turbulence: 0.8 },
  ef3: { label: "EF3", name: "Severe", radius: 9.5, height: 52, wind: 46, strength: 1.25, moveSpeed: 5, turbulence: 1 },
  ef4: { label: "EF4", name: "Devastating", radius: 13, height: 64, wind: 60, strength: 1.55, moveSpeed: 6, turbulence: 1.3 },
  ef5: { label: "EF5", name: "Incredible", radius: 19, height: 80, wind: 82, strength: 2, moveSpeed: 7, turbulence: 1.6 },
};

export function efRating(wind) {
  if (wind < 20) return "EF0";
  if (wind < 32) return "EF1";
  if (wind < 44) return "EF2";
  if (wind < 58) return "EF3";
  if (wind < 74) return "EF4";
  return "EF5";
}

export const LIMITS = {
  radius: { min: 2, max: 30, step: 0.5, unit: "m" },
  height: { min: 20, max: 90, step: 1, unit: "m" },
  wind: { min: 5, max: 95, step: 1, unit: "m/s" },
  strength: { min: 0.2, max: 2.5, step: 0.05, unit: "×" },
  moveSpeed: { min: 0, max: 16, step: 0.5, unit: "m/s" },
  turbulence: { min: 0, max: 2, step: 0.1, unit: "" },
};
