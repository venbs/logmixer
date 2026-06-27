import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { clamp, type Rf2AeProject, type VideoMetadata } from "../app/state";
import { getHudLayout, pointInRect } from "../hud/hud-layout";
import { renderHudFrame } from "../hud/hud-renderer";
import type { RfFlightSample } from "../parser/rf2ae-data";
import { readVideoMetadata } from "../video/video-file";
import { frameValuesAtTime } from "../video/video-clock";
import { SyncTimeline } from "./SyncTimeline";

type PreviewCanvasProps = {
  videoUrl: string;
  project: Rf2AeProject;
  sample: RfFlightSample | null;
  currentTime: number;
  logoUrl?: string;
  disabled?: boolean;
  exportProgress?: number;
  onVideoMetadata: (metadata: VideoMetadata) => void;
  onCurrentTime: (time: number) => void;
  onOffsetChange: (offsetSec: number) => void;
  onHudChange: (hud: Rf2AeProject["hud"]) => void;
};

export type PreviewCanvasHandle = {
  canvas: HTMLCanvasElement | null;
  video: HTMLVideoElement | null;
  redraw: () => void;
  redrawSourceFrame: (sourceImage: CanvasImageSource, videoTime: number) => void;
};

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  startHudX: number;
  startHudY: number;
};

export const PreviewCanvas = forwardRef<PreviewCanvasHandle, PreviewCanvasProps>(function PreviewCanvas(
  {
    videoUrl,
    project,
    sample,
    currentTime,
    logoUrl,
    disabled,
    exportProgress = 0,
    onVideoMetadata,
    onCurrentTime,
    onOffsetChange,
    onHudChange
  },
  ref
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const lastReportedTimeRef = useRef(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [logoImage, setLogoImage] = useState<HTMLImageElement | null>(null);
  const [duration, setDuration] = useState(0);
  const [canvasSize, setCanvasSize] = useState({ width: 1280, height: 720 });
  const [displaySize, setDisplaySize] = useState({ width: 1280, height: 720 });

  const renderFrame = useCallback((sourceImage?: CanvasImageSource | null, sourceTime?: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const video = videoRef.current;
    if (!canvas || !ctx) {
      return;
    }

    const width = video?.videoWidth || 1280;
    const height = video?.videoHeight || 720;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      setCanvasSize((current) => (current.width === width && current.height === height ? current : { width, height }));
    }

    const values = frameValuesAtTime(sample, sourceTime ?? video?.currentTime ?? 0, project.offsetSec);
    renderHudFrame(ctx, {
      video: sourceImage ? null : video,
      sourceImage,
      project,
      values,
      logoImage
    });
  }, [logoImage, project, sample]);

  const redraw = useCallback(() => {
    renderFrame(null);
  }, [renderFrame]);

  const redrawSourceFrame = useCallback((sourceImage: CanvasImageSource, videoTime: number) => {
    renderFrame(sourceImage, videoTime);
  }, [renderFrame]);

  const updateDisplaySize = useCallback(() => {
    const frame = frameRef.current;
    if (!frame) {
      return;
    }
    const rect = frame.getBoundingClientRect();
    const frameWidth = rect.width;
    const frameHeight = rect.height;
    if (frameWidth <= 0 || frameHeight <= 0) {
      return;
    }

    const contentAspect = canvasSize.width / canvasSize.height;
    const frameAspect = frameWidth / frameHeight;
    const nextSize =
      frameAspect > contentAspect
        ? { width: Math.floor(frameHeight * contentAspect), height: Math.floor(frameHeight) }
        : { width: Math.floor(frameWidth), height: Math.floor(frameWidth / contentAspect) };

    setDisplaySize((current) =>
      Math.abs(current.width - nextSize.width) < 1 && Math.abs(current.height - nextSize.height) < 1 ? current : nextSize
    );
  }, [canvasSize]);

  useEffect(() => {
    updateDisplaySize();
    const frame = frameRef.current;
    if (!frame || typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateDisplaySize);
      return () => window.removeEventListener("resize", updateDisplaySize);
    }
    const observer = new ResizeObserver(updateDisplaySize);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [updateDisplaySize]);

  useImperativeHandle(ref, () => ({
    canvas: canvasRef.current,
    video: videoRef.current,
    redraw,
    redrawSourceFrame
  }), [redraw, redrawSourceFrame]);

  useEffect(() => {
    if (!logoUrl) {
      setLogoImage(null);
      return;
    }
    const image = new Image();
    image.onload = () => setLogoImage(image);
    image.src = logoUrl;
  }, [logoUrl]);

  useEffect(() => {
    let cancelled = false;
    if (typeof document.fonts?.load === "function") {
      document.fonts
        .load('700 italic 46px "JetBrains Mono Log Mixer"')
        .then(() => {
          if (!cancelled) {
            redraw();
          }
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [redraw]);

  useEffect(() => {
    let frame = 0;
    const loop = () => {
      redraw();
      const video = videoRef.current;
      if (video && Math.abs(video.currentTime - lastReportedTimeRef.current) > 0.03) {
        lastReportedTimeRef.current = video.currentTime;
        onCurrentTime(video.currentTime);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [onCurrentTime, redraw]);

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    const metadata = readVideoMetadata(video);
    setDuration(metadata.duration);
    onVideoMetadata(metadata);
    redraw();
  };

  const togglePlayback = async () => {
    const video = videoRef.current;
    if (!video || disabled) {
      return;
    }
    if (video.paused) {
      await video.play();
      setIsPlaying(true);
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  const seek = (time: number) => {
    const video = videoRef.current;
    if (!video || disabled) {
      return;
    }
    video.currentTime = clamp(time, 0, duration || 0);
    onCurrentTime(video.currentTime);
    redraw();
  };

  const canvasPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return { x: 0, y: 0 };
    }
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height
    };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || disabled) {
      return;
    }
    const point = canvasPoint(event);
    const layout = getHudLayout(canvas.width, canvas.height, project.hud);
    if (!pointInRect(point.x, point.y, layout.group)) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: point.x,
      startY: point.y,
      startHudX: project.hud.x,
      startHudY: project.hud.y
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const drag = dragRef.current;
    if (!canvas || disabled || !drag || drag.pointerId !== event.pointerId) {
      return;
    }
    const point = canvasPoint(event);
    onHudChange({
      ...project.hud,
      x: clamp(drag.startHudX + (point.x - drag.startX) / canvas.width, -0.2, 1.2),
      y: clamp(drag.startHudY + (point.y - drag.startY) / canvas.height, -0.2, 1.2)
    });
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
    }
  };

  return (
    <section className="preview-shell">
      <div className="canvas-frame" ref={frameRef}>
        <div
          className="canvas-stage"
          style={{
            width: `${displaySize.width}px`,
            height: `${displaySize.height}px`,
            aspectRatio: `${canvasSize.width} / ${canvasSize.height}`
          }}
        >
          <canvas
            ref={canvasRef}
            className={dragRef.current ? "preview-canvas dragging" : "preview-canvas"}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />
          {disabled ? (
            <div className="render-overlay" aria-live="polite">
              <div className="render-copy">
                <strong>{Math.round(Math.min(Math.max(exportProgress, 0), 1) * 100)}%</strong>
                <span>渲染中，请勿关闭网页...</span>
                <div className="render-progress" aria-hidden="true">
                  <div style={{ width: `${Math.min(Math.max(exportProgress, 0), 1) * 100}%` }} />
                </div>
              </div>
            </div>
          ) : null}
        </div>
        <video
          ref={videoRef}
          src={videoUrl || undefined}
          className="source-video"
          playsInline
          preload="metadata"
          onLoadedMetadata={handleLoadedMetadata}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
        />
      </div>
      <div className="transport">
        <button type="button" onClick={togglePlayback} disabled={!videoUrl || disabled}>
          {isPlaying ? "暂停" : "播放"}
        </button>
        <input
          aria-label="视频时间"
          type="range"
          min={0}
          max={duration || 0}
          step={0.001}
          value={Math.min(currentTime, duration || 0)}
          onChange={(event) => seek(Number(event.target.value))}
          disabled={!videoUrl || disabled}
        />
        <span>
          {formatTime(currentTime)} / {formatTime(duration)}
        </span>
      </div>
      <SyncTimeline
        currentTime={currentTime}
        videoDuration={duration}
        offsetSec={project.offsetSec}
        sample={sample}
        disabled={disabled}
        onSeek={seek}
        onOffsetChange={onOffsetChange}
      />
    </section>
  );
});

function formatTime(value: number) {
  if (!Number.isFinite(value)) {
    return "0:00.00";
  }
  const minutes = Math.floor(value / 60);
  const seconds = value - minutes * 60;
  return `${minutes}:${seconds.toFixed(2).padStart(5, "0")}`;
}
