import { clamp } from "../app/state";
import type { RfFlightSample } from "../parser/rf2ae-data";

export type RfFrameValues = Record<string, number>;

export function logTimeForVideoTime(videoTime: number, offsetSec: number) {
  return videoTime + offsetSec;
}

export function frameValuesAtTime(
  sample: RfFlightSample | null,
  videoTime: number,
  offsetSec: number
): RfFrameValues {
  if (!sample || sample.frameCount === 0) {
    return {};
  }

  const logTime = clamp(logTimeForVideoTime(videoTime, offsetSec), 0, sample.durationSec);
  const index = clamp(Math.round(logTime * sample.fps), 0, sample.frameCount - 1);
  const values: RfFrameValues = {};

  for (const name of sample.channelNames) {
    values[name] = sample.channels[name]?.[index] ?? 0;
  }

  return values;
}
