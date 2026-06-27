import { clamp, type Rf2AeProject } from "../app/state";

export const HUD_DESIGN_WIDTH = 744;
export const HUD_DESIGN_HEIGHT = 265;

export type Rect = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type HudLayout = {
  group: Rect;
  leftStick: Rect;
  centerPanel: Rect;
  rightStick: Rect;
};

export function getHudLayout(width: number, height: number, hud: Rf2AeProject["hud"]): HudLayout {
  const scale = clamp(hud.scale, 0.45, 1.8);
  const aspect = HUD_DESIGN_WIDTH / HUD_DESIGN_HEIGHT;
  const hudWidth = Math.min(width * 0.9 * scale, height * 0.45 * aspect * scale);
  const hudHeight = hudWidth / aspect;
  const centerX = hud.x * width;
  const centerY = hud.y * height;
  const group: Rect = {
    x: centerX - hudWidth / 2,
    y: centerY - hudHeight / 2,
    w: hudWidth,
    h: hudHeight
  };

  return {
    group,
    leftStick: scaleDesignRect(group, { x: 0, y: 27, w: 200, h: 200 }),
    centerPanel: scaleDesignRect(group, { x: 211, y: 0, w: 320, h: 265 }),
    rightStick: scaleDesignRect(group, { x: 544, y: 27, w: 200, h: 200 })
  };
}

export function pointInRect(x: number, y: number, rect: Rect) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

function scaleDesignRect(group: Rect, rect: Rect): Rect {
  const scaleX = group.w / HUD_DESIGN_WIDTH;
  const scaleY = group.h / HUD_DESIGN_HEIGHT;
  return {
    x: group.x + rect.x * scaleX,
    y: group.y + rect.y * scaleY,
    w: rect.w * scaleX,
    h: rect.h * scaleY
  };
}
