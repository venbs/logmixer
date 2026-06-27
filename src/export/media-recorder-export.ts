import { getBestMp4MimeType } from "./browser-capabilities";

export type MediaRecorderExportOptions = {
  canvas: HTMLCanvasElement;
  video: HTMLVideoElement;
  fps: number;
  bitrateMbps: number;
  includeAudio?: boolean;
  redrawFrame?: () => void;
  onProgress?: (progress: number, message: string) => void;
};

type CapturableVideo = HTMLVideoElement & {
  captureStream?: () => MediaStream;
  mozCaptureStream?: () => MediaStream;
};

type FrameRequestingTrack = MediaStreamTrack & {
  requestFrame?: () => void;
};

export async function exportCanvasWithMediaRecorder(options: MediaRecorderExportOptions) {
  const mimeType = getBestMp4MimeType();
  if (!mimeType) {
    throw new Error("当前浏览器不支持 MP4 MediaRecorder 导出。请使用支持 video/mp4 的 Chrome / Edge。");
  }
  if (!("captureStream" in options.canvas)) {
    throw new Error("当前浏览器不支持 canvas.captureStream。");
  }
  if (!Number.isFinite(options.video.duration) || options.video.duration <= 0) {
    throw new Error("视频时长不可用，无法导出。");
  }

  const previousTime = options.video.currentTime;
  const wasPaused = options.video.paused;
  const previousPlaybackRate = options.video.playbackRate;
  const previousMuted = options.video.muted;
  const previousVolume = options.video.volume;
  const chunks: Blob[] = [];
  let canvasStream: MediaStream;
  try {
    canvasStream = options.canvas.captureStream(0);
  } catch {
    throw new Error("当前浏览器不支持稳定导出所需的 canvas 手动采帧。请使用新版 Chrome / Edge。");
  }
  const canvasTrack = canvasStream.getVideoTracks()[0] as FrameRequestingTrack | undefined;
  if (typeof canvasTrack?.requestFrame !== "function") {
    canvasStream.getTracks().forEach((track) => track.stop());
    throw new Error("当前浏览器不支持稳定导出所需的 canvas 手动采帧。请使用新版 Chrome / Edge。");
  }
  const audioSourceStream = options.includeAudio ? captureElementStream(options.video) : null;

  audioSourceStream?.getAudioTracks().forEach((track) => {
    canvasStream.addTrack(track);
  });

  const recorder = new MediaRecorder(canvasStream, {
    mimeType,
    videoBitsPerSecond: options.bitrateMbps * 1000 * 1000
  });

  const finished = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        chunks.push(event.data);
      }
    };
    recorder.onerror = (event) => {
      const recorderError = "error" in event ? event.error : null;
      reject(recorderError || new Error("MediaRecorder 导出失败。"));
    };
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType }));
    };
  });

  let progressFrame = 0;
  let captureTimer = 0;
  let stopRequested = false;
  const frameIntervalMs = 1000 / options.fps;

  const stopTracks = () => {
    canvasStream.getTracks().forEach((track) => track.stop());
    audioSourceStream?.getTracks().forEach((track) => track.stop());
  };

  const stopRecorder = () => {
    if (stopRequested) {
      return;
    }
    stopRequested = true;
    if (recorder.state !== "inactive") {
      recorder.stop();
    }
  };

  const captureFrame = () => {
    options.redrawFrame?.();
    canvasTrack.requestFrame?.();
  };

  try {
    options.video.pause();
    options.video.playbackRate = 1;
    options.video.muted = true;
    options.video.volume = 0;
    await seekVideo(options.video, 0);

    recorder.start();
    options.onProgress?.(0, "导出开始");
    captureFrame();

    const tick = () => {
      const progress = Math.min(options.video.currentTime / options.video.duration, 1);
      options.onProgress?.(progress, `导出中 ${Math.round(progress * 100)}%`);
      if (options.video.ended || options.video.currentTime >= options.video.duration - 0.03) {
        stopRecorder();
        return;
      }
      progressFrame = requestAnimationFrame(tick);
    };

    let nextCaptureAt = performance.now() + frameIntervalMs;
    const captureLoop = () => {
      if (stopRequested || recorder.state === "inactive") {
        return;
      }
      captureFrame();
      nextCaptureAt += frameIntervalMs;
      const now = performance.now();
      if (nextCaptureAt < now) {
        nextCaptureAt = now + frameIntervalMs;
      }
      captureTimer = window.setTimeout(captureLoop, Math.max(0, nextCaptureAt - now));
    };

    options.video.addEventListener("ended", stopRecorder, { once: true });
    progressFrame = requestAnimationFrame(tick);
    await options.video.play();
    captureTimer = window.setTimeout(captureLoop, frameIntervalMs);
    const blob = await finished;
    options.onProgress?.(1, "导出完成");
    return { blob, mimeType };
  } finally {
    cancelAnimationFrame(progressFrame);
    window.clearTimeout(captureTimer);
    stopTracks();
    options.video.removeEventListener("ended", stopRecorder);
    options.video.pause();
    options.video.playbackRate = previousPlaybackRate;
    options.video.muted = previousMuted;
    options.video.volume = previousVolume;
    await seekVideo(options.video, previousTime).catch(() => undefined);
    if (!wasPaused) {
      options.video.play().catch(() => undefined);
    }
  }
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function captureElementStream(video: CapturableVideo) {
  const capture = video.captureStream || video.mozCaptureStream;
  if (!capture) {
    return null;
  }
  try {
    return capture.call(video);
  } catch {
    return null;
  }
}

function seekVideo(video: HTMLVideoElement, time: number) {
  return new Promise<void>((resolve, reject) => {
    const target = Math.min(Math.max(time, 0), video.duration || time);
    const handleSeeked = () => {
      cleanup();
      resolve();
    };
    const handleError = () => {
      cleanup();
      reject(video.error || new Error("视频 seek 失败。"));
    };
    const cleanup = () => {
      video.removeEventListener("seeked", handleSeeked);
      video.removeEventListener("error", handleError);
    };

    if (Math.abs(video.currentTime - target) < 0.01) {
      resolve();
      return;
    }

    video.addEventListener("seeked", handleSeeked, { once: true });
    video.addEventListener("error", handleError, { once: true });
    video.currentTime = target;
  });
}
