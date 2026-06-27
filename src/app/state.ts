export type HudSlots = [string, string, string, string];

export type StickMode = "mode2" | "mode1";

export type Rf2AeProject = {
  videoFileName: string;
  logFileName: string;
  selectedFlightIndex: number;
  offsetSec: number;
  stickMode: StickMode;
  themeColor: string;
  logoUrl?: string;
  videoFps: number;
  exportFps: number;
  exportBitrateMbps: number;
  hud: {
    x: number;
    y: number;
    scale: number;
    opacity: number;
    valueScale: number;
    slots: HudSlots;
  };
};

export type VideoMetadata = {
  duration: number;
  width: number;
  height: number;
};

export type ExportState = {
  active: boolean;
  progress: number;
  message: string;
};

export const DEFAULT_SLOTS: HudSlots = [
  "rf_vbat_v",
  "rf_headspeed_rpm",
  "rf_ibat_a",
  "rf_esc_consumption_mah"
];

export const DEFAULT_LOGO_URL = `${import.meta.env.BASE_URL}venbs-logo.png`;

export const DEFAULT_PROJECT: Rf2AeProject = {
  videoFileName: "",
  logFileName: "",
  selectedFlightIndex: 0,
  offsetSec: 0,
  stickMode: "mode2",
  themeColor: "#95FF00",
  logoUrl: DEFAULT_LOGO_URL,
  videoFps: 60,
  exportFps: 60,
  exportBitrateMbps: 30,
  hud: {
    x: 0.5,
    y: 0.5,
    scale: 1,
    opacity: 0.4,
    valueScale: 1,
    slots: DEFAULT_SLOTS
  }
};

export const THEME_COLORS = [
  "#95FF00",
  "#00d4ff",
  "#ffb020",
  "#ff4d8d"
];

export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}
