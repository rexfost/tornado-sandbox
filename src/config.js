export const WORLD = {
  size: 400,
  half: 200,
  tornadoBounds: 120,
  maxBodies: 2400,
  gravity: -12,
};

export const DEFAULT_TUNING = {
  radius: 7,
  height: 42,
  wind: 32,
  strength: 1,
  moveSpeed: 4,
  turbulence: 0.8,
};

export const LIMITS = {
  radius: { min: 2, max: 30, step: 0.5, unit: "m" },
  height: { min: 20, max: 90, step: 1, unit: "m" },
  wind: { min: 5, max: 95, step: 1, unit: "m/s" },
  strength: { min: 0.2, max: 2.5, step: 0.05, unit: "×" },
  moveSpeed: { min: 0, max: 16, step: 0.5, unit: "m/s" },
  turbulence: { min: 0, max: 2, step: 0.1, unit: "" },
};
