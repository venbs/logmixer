import { clamp } from "../app/state";
import type { RfFlightSample } from "../parser/rf2ae-data";
import { logTimeForVideoTime } from "../video/video-clock";

type SyncTimelineProps = {
  currentTime: number;
  videoDuration: number;
  offsetSec: number;
  sample: RfFlightSample | null;
  disabled?: boolean;
  onSeek: (time: number) => void;
  onOffsetChange: (offsetSec: number) => void;
};

export function SyncTimeline({
  currentTime,
  videoDuration,
  offsetSec,
  sample,
  disabled,
  onSeek,
  onOffsetChange
}: SyncTimelineProps) {
  const yawCurve = pickYawCurve(sample);
  const yawPath = buildYawPath(sample, yawCurve?.channel ?? "");
  const videoPct = videoDuration > 0 ? clamp((currentTime / videoDuration) * 100, 0, 100) : 0;
  const logTime = sample ? clamp(logTimeForVideoTime(currentTime, offsetSec), 0, sample.durationSec) : 0;
  const logPct = sample && sample.durationSec > 0 ? clamp((logTime / sample.durationSec) * 100, 0, 100) : 0;

  const seekFromPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || videoDuration <= 0) {
      return;
    }
    const ratio = pointerRatio(event);
    onSeek(ratio * videoDuration);
  };

  const offsetFromPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || !sample || sample.durationSec <= 0) {
      return;
    }
    const ratio = pointerRatio(event);
    const targetLogTime = ratio * sample.durationSec;
    onOffsetChange(Number((targetLogTime - currentTime).toFixed(3)));
  };

  return (
    <div className="sync-timeline">
      <div className="sync-readout">
        <span>视频 {formatTime(currentTime)}</span>
        <span>日志 {sample ? formatTime(logTime) : "-"}</span>
        <span>Offset {offsetSec >= 0 ? "+" : ""}{offsetSec.toFixed(2)}s</span>
      </div>

      <div className="timeline-row">
        <span className="timeline-label">Video</span>
        <div
          className={disabled ? "timeline-track disabled" : "timeline-track"}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            seekFromPointer(event);
          }}
          onPointerMove={(event) => {
            if (event.buttons === 1) {
              seekFromPointer(event);
            }
          }}
        >
          <div className="timeline-fill" style={{ width: `${videoPct}%` }} />
          <i className="timeline-marker video-marker" style={{ left: `${videoPct}%` }} />
        </div>
      </div>

      <div className="timeline-row">
        <span className="timeline-label">{yawCurve?.label ?? "Log"}</span>
        <div
          className={disabled ? "timeline-track curve-track disabled" : "timeline-track curve-track"}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            offsetFromPointer(event);
          }}
          onPointerMove={(event) => {
            if (event.buttons === 1) {
              offsetFromPointer(event);
            }
          }}
        >
          {yawPath ? (
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <path className="yaw-baseline" d="M 0 50 L 100 50" />
              <path className="yaw-curve" d={yawPath} />
            </svg>
          ) : (
            <span className="timeline-empty">加载日志后显示 RC Yaw 曲线</span>
          )}
          <i className="timeline-marker log-marker" style={{ left: `${logPct}%` }} />
        </div>
      </div>
    </div>
  );
}

function pointerRatio(event: React.PointerEvent<HTMLDivElement>) {
  const rect = event.currentTarget.getBoundingClientRect();
  return clamp((event.clientX - rect.left) / Math.max(rect.width, 1), 0, 1);
}

function pickYawCurve(sample: RfFlightSample | null) {
  if (!sample) {
    return null;
  }
  if (sample.channelNames.includes("rf_rc_yaw_norm")) {
    return { channel: "rf_rc_yaw_norm", label: "RC Yaw" };
  }
  if (sample.channelNames.includes("rf_att_yaw_norm")) {
    return { channel: "rf_att_yaw_norm", label: "Att Yaw" };
  }
  return null;
}

function buildYawPath(sample: RfFlightSample | null, channel: string) {
  if (!sample || !channel) {
    return "";
  }
  const values = sample.channels[channel] || [];
  if (values.length < 2) {
    return "";
  }
  const step = Math.max(1, Math.ceil(values.length / 700));
  const last = values.length - 1;
  const commands: string[] = [];

  for (let index = 0; index < values.length; index += step) {
    const x = (index / last) * 100;
    const y = 50 - clamp(values[index], -1, 1) * 42;
    commands.push(`${commands.length === 0 ? "M" : "L"} ${x.toFixed(3)} ${y.toFixed(3)}`);
  }

  if ((values.length - 1) % step !== 0) {
    const y = 50 - clamp(values[last], -1, 1) * 42;
    commands.push(`L 100 ${y.toFixed(3)}`);
  }

  return commands.join(" ");
}

function formatTime(value: number) {
  if (!Number.isFinite(value)) {
    return "0:00.00";
  }
  const minutes = Math.floor(value / 60);
  const seconds = value - minutes * 60;
  return `${minutes}:${seconds.toFixed(2).padStart(5, "0")}`;
}
