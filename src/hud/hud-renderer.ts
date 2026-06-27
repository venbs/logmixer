import type { Rf2AeProject } from "../app/state";
import type { RfFrameValues } from "../video/video-clock";
import { HUD_DESIGN_HEIGHT, HUD_DESIGN_WIDTH, getHudLayout, type Rect } from "./hud-layout";
import { formatSlotValue } from "./hud-model";

export type HudRenderInput = {
  video?: HTMLVideoElement | null;
  sourceImage?: CanvasImageSource | null;
  project: Rf2AeProject;
  values: RfFrameValues;
  logoImage?: HTMLImageElement | null;
};

export function renderHudFrame(ctx: CanvasRenderingContext2D, input: HudRenderInput) {
  const { canvas } = ctx;
  const width = canvas.width;
  const height = canvas.height;

  drawVideoOrPlaceholder(ctx, input.video, input.sourceImage);

  const layout = getHudLayout(width, height, input.project.hud);
  drawHudOverlay(ctx, layout.group, input);
}

function drawVideoOrPlaceholder(
  ctx: CanvasRenderingContext2D,
  video?: HTMLVideoElement | null,
  sourceImage?: CanvasImageSource | null
) {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);

  if (sourceImage) {
    ctx.drawImage(sourceImage, 0, 0, width, height);
    return;
  }

  if (video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
    ctx.drawImage(video, 0, 0, width, height);
    return;
  }

  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "#111714");
  gradient.addColorStop(0.55, "#27352c");
  gradient.addColorStop(1, "#0b0d0f");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

function drawHudOverlay(ctx: CanvasRenderingContext2D, group: Rect, input: HudRenderInput) {
  const scaleX = group.w / HUD_DESIGN_WIDTH;
  const scaleY = group.h / HUD_DESIGN_HEIGHT;
  const project = input.project;
  const themeColor = project.themeColor;
  const labelColor = getLabelColor(themeColor);
  const sticks = getStickValues(input.values, project.stickMode);

  ctx.save();
  ctx.translate(group.x, group.y);
  ctx.scale(scaleX, scaleY);
  drawStickPanel(ctx, 0, {
    x: sticks.left.x,
    y: sticks.left.y,
    themeColor,
    panelOpacity: project.hud.opacity
  });
  drawStickPanel(ctx, 544, {
    x: sticks.right.x,
    y: sticks.right.y,
    themeColor,
    panelOpacity: project.hud.opacity
  });
  drawCenterPanel(ctx, project, input.values, labelColor, input.logoImage);
  ctx.restore();
}

function getStickValues(values: RfFrameValues, mode: Rf2AeProject["stickMode"]) {
  const roll = values.rf_rc_roll_norm ?? 0;
  const pitch = values.rf_rc_pitch_norm ?? 0;
  const yaw = values.rf_rc_yaw_norm ?? 0;
  const collective = values.rf_rc_collective_norm ?? 0;

  if (mode === "mode1") {
    return {
      left: { x: yaw, y: -pitch },
      right: { x: roll, y: -collective }
    };
  }

  return {
    left: { x: yaw, y: -collective },
    right: { x: roll, y: -pitch }
  };
}

function drawStickPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  stick: { x: number; y: number; themeColor: string; panelOpacity: number }
) {
  roundedRect(ctx, { x, y: 27, w: 200, h: 200 }, 20, rgba(0, 0, 0, stick.panelOpacity));

  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.fillRect(x + 99, 31, 2, 12);
  ctx.fillRect(x + 99, 211, 2, 12);
  ctx.fillRect(x + 4, 126, 12, 2);
  ctx.fillRect(x + 184, 126, 12, 2);

  ctx.fillStyle = stick.themeColor;
  ctx.beginPath();
  ctx.arc(x + 100 + clampUnit(stick.x) * 50, 127 + clampUnit(stick.y) * 50, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCenterPanel(
  ctx: CanvasRenderingContext2D,
  project: Rf2AeProject,
  values: RfFrameValues,
  labelColor: string,
  logoImage?: HTMLImageElement | null
) {
  ctx.save();
  ctx.fillStyle = rgba(0, 0, 0, project.hud.opacity);
  ctx.fill(getCenterPanelPath());
  ctx.restore();

  drawLogo(ctx, labelColor, logoImage);

  project.hud.slots.forEach((channelName, index) => {
    const slot = formatSlotValue(channelName, values[channelName]);
    drawDataSlot(ctx, DATA_SLOT_LAYOUTS[index], slot.label, slot.value, labelColor, project.hud.valueScale);
  });
}

function drawLogo(
  ctx: CanvasRenderingContext2D,
  _themeColor: string,
  logoImage?: HTMLImageElement | null
) {
  if (logoImage?.complete && logoImage.naturalWidth > 0) {
    const rect = { x: 306, y: 8, w: 140, h: 58 };
    const scale = Math.min(rect.w / logoImage.naturalWidth, rect.h / logoImage.naturalHeight);
    const w = logoImage.naturalWidth * scale;
    const h = logoImage.naturalHeight * scale;
    ctx.drawImage(logoImage, rect.x + (rect.w - w) / 2, rect.y + (rect.h - h) / 2, w, h);
  }
}

function drawDataSlot(
  ctx: CanvasRenderingContext2D,
  layout: DataSlotLayout,
  label: string,
  value: string,
  themeColor: string,
  valueScale: number
) {
  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = themeColor;
  ctx.font = `800 20px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`;
  drawFittedText(ctx, label, layout.labelX, layout.labelY, layout.labelWidth, layout.labelAlign);
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 italic ${Math.max(30, 46 * valueScale)}px "JetBrains Mono Log Mixer", "JetBrains Mono", monospace`;
  drawFittedText(ctx, value, layout.valueX, layout.valueY, layout.valueWidth, layout.valueAlign);
  ctx.restore();
}

function drawFittedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  align: CanvasTextAlign
) {
  ctx.textAlign = align;
  if (ctx.measureText(text).width <= maxWidth) {
    ctx.fillText(text, x, y);
    return;
  }
  ctx.save();
  const currentFont = ctx.font;
  const match = currentFont.match(/(\d+(?:\.\d+)?)px/);
  const currentSize = match ? Number(match[1]) : 24;
  const nextSize = Math.max(12, currentSize * (maxWidth / Math.max(ctx.measureText(text).width, 1)));
  ctx.font = currentFont.replace(/(\d+(?:\.\d+)?)px/, `${nextSize}px`);
  ctx.fillText(text, x, y);
  ctx.restore();
}

function roundedRect(ctx: CanvasRenderingContext2D, rect: Rect, radius: number, fillStyle: string) {
  ctx.save();
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.w, rect.h, radius);
  ctx.fill();
  ctx.restore();
}

function clampUnit(value: number) {
  return Math.min(Math.max(value, -1), 1);
}

function rgba(r: number, g: number, b: number, a: number) {
  return `rgba(${r}, ${g}, ${b}, ${Math.min(Math.max(a, 0.1), 0.92)})`;
}

type DataSlotLayout = {
  labelX: number;
  labelY: number;
  labelWidth: number;
  labelAlign: CanvasTextAlign;
  valueX: number;
  valueY: number;
  valueWidth: number;
  valueAlign: CanvasTextAlign;
};

const DATA_SLOT_LAYOUTS: DataSlotLayout[] = [
  { labelX: 226, labelY: 86, labelWidth: 118, labelAlign: "left", valueX: 225, valueY: 130, valueWidth: 122, valueAlign: "left" },
  { labelX: 520, labelY: 86, labelWidth: 98, labelAlign: "right", valueX: 520, valueY: 130, valueWidth: 98, valueAlign: "right" },
  { labelX: 226, labelY: 164, labelWidth: 118, labelAlign: "left", valueX: 225, valueY: 208, valueWidth: 105, valueAlign: "left" },
  { labelX: 436, labelY: 164, labelWidth: 84, labelAlign: "left", valueX: 520, valueY: 208, valueWidth: 84, valueAlign: "right" }
];

const CENTER_PANEL_PATH_DATA =
  "M287.272 1.57272C289.732 0.534751 292.376 0 295.046 0H446.954C449.624 0 452.268 0.534752 454.728 1.57272L518.774 28.5922C526.183 31.718 531 38.9777 531 47.0194V217.981C531 226.022 526.183 233.282 518.774 236.408L454.728 263.427C452.268 264.465 449.624 265 446.954 265H295.046C292.376 265 289.732 264.465 287.272 263.427L223.226 236.408C215.817 233.282 211 226.022 211 217.981V47.0194C211 38.9776 215.817 31.718 223.226 28.5922L287.272 1.57272Z";

const LOGO_PATH_DEFS = [
  {
    d: "M394.282 41.5451L396.932 35.668L366.455 37.9346L353.129 44.5228L375.652 47.5339L348.412 47.0606L337.046 52.9234L375.236 53.2398L377.022 55.7633L388.95 44.832L370.995 42.2752L394.282 41.5451Z",
    accent: false
  },
  {
    d: "M398.19 54.517L391.174 54.1364L410.529 10L423.868 15.4204L398.19 54.517Z",
    accent: false
  },
  {
    d: "M395.683 62.9272L384.885 62.9201L388.198 56.0107L399.246 56.7504L395.683 62.9272Z",
    accent: false
  },
  {
    d: "M400.766 28.0093L357.253 27.8951L357.139 31.1084L341.255 39.0333L353.709 22.8291L306 39.5922L331.851 36.3695L309.011 64.6561L365.278 35.0685L398.559 32.9826L400.766 28.0093Z",
    accent: true
  },
  {
    d: "M417.334 28.5137L414.63 32.7282L445.88 29.729L417.334 28.5137Z",
    accent: true
  },
  {
    d: "M361.26 11.0203L357.512 18.579L366.631 10.5898L361.26 11.0203Z",
    accent: false
  },
  {
    d: "M368.441 12.9849L359.443 18.8834L369.735 16.3242L368.441 12.9849Z",
    accent: false
  }
];

let centerPanelPath: Path2D | null = null;
let logoPaths: Array<{ path: Path2D; accent: boolean }> | null = null;

function getCenterPanelPath() {
  centerPanelPath ??= new Path2D(CENTER_PANEL_PATH_DATA);
  return centerPanelPath;
}

function getLogoPaths() {
  logoPaths ??= LOGO_PATH_DEFS.map((definition) => ({
    path: new Path2D(definition.d),
    accent: definition.accent
  }));
  return logoPaths;
}

function getLabelColor(themeColor: string) {
  return themeColor.toLowerCase() === "#95ff00" ? "#B1FF2B" : themeColor;
}
