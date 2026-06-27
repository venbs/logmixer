import type { ChangeEvent } from "react";
import {
  DEFAULT_LOGO_URL,
  THEME_COLORS,
  type ExportState,
  type HudSlots,
  type Rf2AeProject,
  type VideoMetadata
} from "../app/state";
import type { RecorderCapabilities } from "../export/browser-capabilities";
import type { RfFlightSample, RfParsedLog } from "../parser/rf2ae-data";
import { ChannelSlotPicker } from "./ChannelSlotPicker";

type SidebarProps = {
  project: Rf2AeProject;
  parsedLog: RfParsedLog | null;
  sample: RfFlightSample | null;
  videoMetadata: VideoMetadata | null;
  capabilities: RecorderCapabilities;
  status: string;
  exportState: ExportState;
  onProjectChange: (project: Rf2AeProject) => void;
  onVideoFile: (file: File) => void;
  onLogFile: (file: File) => void;
  onLogoFile: (file: File) => void;
  onLogoClear: () => void;
  onExport: () => void;
};

export function Sidebar({
  project,
  parsedLog,
  sample,
  videoMetadata,
  capabilities,
  status,
  exportState,
  onProjectChange,
  onVideoFile,
  onLogFile,
  onLogoFile,
  onLogoClear,
  onExport
}: SidebarProps) {
  const channels = sample?.channelNames ?? [];
  const controlsDisabled = exportState.active;
  const exportCapabilityMessage = capabilities.unsupportedReason || capabilities.mp4MimeType;
  const canExport = Boolean(videoMetadata && sample && !capabilities.unsupportedReason && !controlsDisabled);
  const logoFileName = project.logoUrl === DEFAULT_LOGO_URL ? "Venbs Logo.png" : project.logoUrl ? "已加载自定义 Logo" : "";

  const updateProject = (patch: Partial<Rf2AeProject>) => {
    onProjectChange({ ...project, ...patch });
  };

  const updateHud = (patch: Partial<Rf2AeProject["hud"]>) => {
    onProjectChange({ ...project, hud: { ...project.hud, ...patch } });
  };

  const updateSlot = (slotIndex: number, value: string) => {
    const slots = [...project.hud.slots] as HudSlots;
    slots[slotIndex] = value;
    updateHud({ slots });
  };

  const updateExportFps = (fps: number) => {
    updateProject({ exportFps: fps, videoFps: fps });
  };

  return (
    <aside className="sidebar">
      <header className="sidebar-header">
        <div>
          <p className="eyebrow">Rotorlifht日志叠加工具</p>
          <h1>LOG MIXER</h1>
        </div>
        <span className="browser-pill">Chrome / Edge</span>
      </header>

      <section className="panel">
        <h2>素材</h2>
        <FileField
          label="视频"
          actionLabel="导入 MP4 / MOV"
          fileName={project.videoFileName}
          accept="video/mp4,video/quicktime,.mp4,.mov,.m4v"
          disabled={controlsDisabled}
          onFile={onVideoFile}
        />
        {videoMetadata ? (
          <p className="inline-meta">
            {videoMetadata.width} x {videoMetadata.height} · {videoMetadata.duration.toFixed(2)}s
          </p>
        ) : null}

        <FileField
          label="日志"
          actionLabel="导入 BBL"
          fileName={project.logFileName}
          accept=".BBL,.bbl"
          disabled={controlsDisabled}
          onFile={onLogFile}
        />

        {parsedLog ? (
          <label className="field">
            <span>Flight</span>
            <select
              value={project.selectedFlightIndex}
              disabled={controlsDisabled}
              onChange={(event) => updateProject({ selectedFlightIndex: Number(event.target.value) })}
            >
              {parsedLog.summaries.map((summary) => (
                <option key={summary.index} value={summary.index} disabled={!summary.ok}>
                  {summary.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </section>

      <section className="panel">
        <h2>HUD</h2>
        <label className="field">
          <span>摇杆模式</span>
          <select
            value={project.stickMode}
            disabled={controlsDisabled}
            onChange={(event) => updateProject({ stickMode: event.target.value as Rf2AeProject["stickMode"] })}
          >
            <option value="mode2">MODE2 美国手</option>
            <option value="mode1">MODE1 日本手</option>
          </select>
        </label>
        <label className="field">
          <span>缩放</span>
          <input
            type="range"
            min={0.45}
            max={1.8}
            step={0.01}
            value={project.hud.scale}
            disabled={controlsDisabled}
            onChange={(event) => updateHud({ scale: Number(event.target.value) })}
          />
        </label>
        <div className="swatches" aria-label="主题色">
          {THEME_COLORS.map((color) => (
            <button
              key={color}
              className={color === project.themeColor ? "swatch selected" : "swatch"}
              style={{ background: color }}
              aria-label={`主题色 ${color}`}
              title={color}
              disabled={controlsDisabled}
              onClick={() => updateProject({ themeColor: color })}
            />
          ))}
          <label className="custom-swatch" title="自定义主题色">
            <input
              type="color"
              value={normalizeColor(project.themeColor)}
              disabled={controlsDisabled}
              onChange={(event) => updateProject({ themeColor: event.target.value })}
            />
          </label>
        </div>
        <FileField
          label="Logo"
          actionLabel="导入 PNG"
          fileName={logoFileName}
          accept="image/png"
          disabled={controlsDisabled}
          onFile={onLogoFile}
          onClear={project.logoUrl ? onLogoClear : undefined}
        />
        {channels.length > 0 ? (
          <div className="slot-grid">
            {project.hud.slots.map((slot, index) => (
              <ChannelSlotPicker
                key={index}
                index={index}
                value={slot}
                channels={channels}
                disabled={controlsDisabled}
                onChange={(value) => updateSlot(index, value)}
              />
            ))}
          </div>
        ) : (
          <p className="hint">加载 BBL 后可选择通道。</p>
        )}
      </section>

      <section className="panel">
        <h2>导出</h2>
        <div className="export-grid">
          <label className="field">
            <span>FPS</span>
            <select
              value={project.exportFps}
              disabled={controlsDisabled}
              onChange={(event) => updateExportFps(Number(event.target.value))}
            >
              <option value={24}>24</option>
              <option value={30}>30</option>
              <option value={50}>50</option>
              <option value={60}>60</option>
            </select>
          </label>
          <label className="field">
            <span>码率 Mbps</span>
            <select
              value={project.exportBitrateMbps}
              disabled={controlsDisabled}
              onChange={(event) => updateProject({ exportBitrateMbps: Number(event.target.value) })}
            >
              <option value={8}>8</option>
              <option value={16}>16</option>
              <option value={30}>30</option>
              <option value={50}>50</option>
            </select>
          </label>
        </div>
        <p className={capabilities.unsupportedReason ? "capability warn" : "capability ok"}>
          {exportCapabilityMessage}
        </p>
        <button
          type="button"
          className="primary-button"
          disabled={!canExport}
          title={capabilities.unsupportedReason || "导出 MP4"}
          onClick={onExport}
        >
          {exportState.active ? "渲染中..." : "导出 MP4"}
        </button>
      </section>

      <footer className="status-box">{exportState.active ? exportState.message : status}</footer>
    </aside>
  );
}

type FileFieldProps = {
  label: string;
  actionLabel: string;
  fileName?: string;
  accept: string;
  disabled?: boolean;
  onFile: (file: File) => void;
  onClear?: () => void;
};

function FileField({ label, actionLabel, fileName, accept, disabled, onFile, onClear }: FileFieldProps) {
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onFile(file);
    }
    event.target.value = "";
  };

  return (
    <div className={fileName ? "file-field has-file" : "file-field"}>
      <span className="field-label">{label}</span>
      <div className={onClear ? "file-row has-clear" : "file-row"}>
        <label className="file-picker">
          <span className="file-control">
            <strong>{actionLabel}</strong>
            <em>{fileName || "未导入"}</em>
          </span>
          <input type="file" accept={accept} disabled={disabled} onChange={handleChange} />
        </label>
        {onClear ? (
          <button
            type="button"
            className="file-clear-button"
            aria-label={`清除 ${label}`}
            title={`清除 ${label}`}
            disabled={disabled}
            onClick={onClear}
          >
            ×
          </button>
        ) : null}
      </div>
    </div>
  );
}

function normalizeColor(color: string) {
  return /^#[0-9a-f]{6}$/i.test(color) ? color : "#95FF00";
}
