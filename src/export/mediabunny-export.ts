import {
  BlobSource,
  BufferTarget,
  CanvasSource,
  EncodedAudioPacketSource,
  EncodedPacketSink,
  Input,
  MP4,
  Mp4OutputFormat,
  Output,
  QTFF,
  VideoSampleSink,
  canEncodeVideo,
  type EncodedPacket,
  type VideoSample
} from "mediabunny";
import { getWebCodecsUnsupportedReason } from "./browser-capabilities";

export type MediabunnyExportOptions = {
  canvas: HTMLCanvasElement;
  video: HTMLVideoElement;
  sourceFile?: File;
  fps: number;
  bitrateMbps: number;
  redrawFrame?: () => void;
  renderFrame?: (sourceImage: CanvasImageSource, videoTime: number) => void;
  onProgress?: (progress: number, message: string) => void;
};

type AudioCopySetup = {
  source: EncodedAudioPacketSource;
  packets: EncodedPacket[];
  decoderConfig?: AudioDecoderConfig;
};

type AudioCopyResult = {
  hasAudio: boolean;
  warning?: string;
};

type VideoDecodeSetup = {
  input: Input;
  sink: VideoSampleSink;
  firstTimestamp: number;
  duration: number;
};

export async function exportCanvasWithMediabunny(options: MediabunnyExportOptions) {
  const unsupportedWebCodecsReason = getWebCodecsUnsupportedReason();
  if (unsupportedWebCodecsReason) {
    throw new Error(unsupportedWebCodecsReason);
  }
  if (!Number.isFinite(options.video.duration) || options.video.duration <= 0) {
    throw new Error("视频时长不可用，无法导出。");
  }

  const bitrate = options.bitrateMbps * 1000 * 1000;
  const canEncode = await canEncodeVideo("avc", {
    width: options.canvas.width,
    height: options.canvas.height,
    bitrate
  }).catch(() => false);
  if (!canEncode) {
    throw new Error("当前浏览器不支持该分辨率/码率的 AVC/H.264 WebCodecs 编码。");
  }

  const previousTime = options.video.currentTime;
  const wasPaused = options.video.paused;
  const previousPlaybackRate = options.video.playbackRate;
  const videoDecode = await prepareVideoDecode(options.sourceFile, options.video.duration);
  const exportDuration = videoDecode.setup?.duration || options.video.duration;
  const frameDuration = 1 / options.fps;
  const frameCount = Math.max(1, Math.floor(exportDuration * options.fps + 0.000001));
  const target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target
  });
  const canvasSource = new CanvasSource(options.canvas, {
    codec: "avc",
    bitrate,
    keyFrameInterval: 1,
    bitrateMode: "variable",
    latencyMode: "quality",
    alpha: "discard"
  });
  const outputDuration = frameCount * frameDuration;
  const audioSetup = await prepareAudioCopy(options.sourceFile, output, outputDuration);

  output.addVideoTrack(canvasSource, { frameRate: options.fps });
  if (audioSetup.setup) {
    output.addAudioTrack(audioSetup.setup.source);
  }

  try {
    options.video.pause();
    options.video.playbackRate = 1;
    await waitForVideoData(options.video);
    await output.start();

    if (videoDecode.setup && options.renderFrame) {
      await encodeDecodedVideoFrames({
        setup: videoDecode.setup,
        canvas: options.canvas,
        canvasSource,
        frameCount,
        frameDuration,
        fps: options.fps,
        renderFrame: options.renderFrame,
        onProgress: options.onProgress
      });
    } else {
      await encodeSeekedVideoFrames({
        video: options.video,
        canvasSource,
        frameCount,
        frameDuration,
        fps: options.fps,
        sourceDuration: exportDuration,
        redrawFrame: options.redrawFrame,
        onProgress: options.onProgress
      });
    }

    canvasSource.close();
    const audioResult = await copyAudioPackets(audioSetup.setup, options.onProgress);
    await output.finalize();

    if (!target.buffer) {
      throw new Error("Mediabunny 没有生成输出文件。");
    }

    options.onProgress?.(1, "导出完成");
    return {
      blob: new Blob([target.buffer], { type: "video/mp4" }),
      mimeType: "video/mp4",
      hasAudio: audioResult.hasAudio,
      audioWarning: audioResult.warning || audioSetup.warning
    };
  } catch (error) {
    if (output.state === "started") {
      await output.cancel().catch(() => undefined);
    }
    throw error;
  } finally {
    videoDecode.setup?.input.dispose();
    options.video.pause();
    options.video.playbackRate = previousPlaybackRate;
    await seekVideo(options.video, previousTime).catch(() => undefined);
    if (!wasPaused) {
      options.video.play().catch(() => undefined);
    }
  }
}

async function prepareVideoDecode(
  sourceFile: File | undefined,
  fallbackDuration: number
): Promise<{ setup?: VideoDecodeSetup; warning?: string }> {
  if (!sourceFile) {
    return { warning: "没有保留原始视频文件" };
  }

  const input = new Input({
    formats: [MP4, QTFF],
    source: new BlobSource(sourceFile)
  });

  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) {
      input.dispose();
      return { warning: "原文件没有视频轨" };
    }

    if (!(await track.canDecode())) {
      input.dispose();
      return { warning: "当前浏览器无法直接解码原视频轨，已回退到 video 元素取帧" };
    }

    const firstTimestamp = await track.getFirstTimestamp();
    const endTimestamp = await track
      .computeDuration({ skipLiveWait: true })
      .catch(async () => (await track.getDurationFromMetadata({ skipLiveWait: true })) ?? firstTimestamp + fallbackDuration);
    const duration = Math.max(0, endTimestamp - firstTimestamp);

    return {
      setup: {
        input,
        sink: new VideoSampleSink(track),
        firstTimestamp,
        duration: Number.isFinite(duration) && duration > 0 ? duration : fallbackDuration
      }
    };
  } catch (error) {
    input.dispose();
    return { warning: videoDecodeWarningMessage(error) };
  }
}

async function encodeDecodedVideoFrames({
  setup,
  canvas,
  canvasSource,
  frameCount,
  frameDuration,
  fps,
  renderFrame,
  onProgress
}: {
  setup: VideoDecodeSetup;
  canvas: HTMLCanvasElement;
  canvasSource: CanvasSource;
  frameCount: number;
  frameDuration: number;
  fps: number;
  renderFrame: (sourceImage: CanvasImageSource, videoTime: number) => void;
  onProgress?: (progress: number, message: string) => void;
}) {
  let frameIndex = 0;
  let lastSample: VideoSample | null = null;
  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = canvas.width;
  sourceCanvas.height = canvas.height;
  const sourceCtx = sourceCanvas.getContext("2d");
  if (!sourceCtx) {
    throw new Error("无法创建视频旋转校正画布。");
  }

  try {
    for await (const decodedSample of setup.sink.samplesAtTimestamps(targetSourceTimestamps(setup, frameCount, frameDuration))) {
      if (decodedSample) {
        lastSample?.close();
        lastSample = decodedSample;
      }

      if (!lastSample) {
        throw new Error("无法读取源视频首帧。");
      }

      const timestamp = frameIndex * frameDuration;
      sourceCtx.clearRect(0, 0, sourceCanvas.width, sourceCanvas.height);
      lastSample.draw(sourceCtx, 0, 0, sourceCanvas.width, sourceCanvas.height);
      renderFrame(sourceCanvas, timestamp);
      await canvasSource.add(timestamp, frameDuration, { keyFrame: frameIndex % fps === 0 });

      frameIndex++;
      if (frameIndex % 5 === 0 || frameIndex === frameCount) {
        const videoProgress = frameIndex / frameCount;
        onProgress?.(videoProgress * 0.98, `编码中 ${Math.round(videoProgress * 100)}%`);
        await yieldToBrowser();
      }
    }
  } finally {
    lastSample?.close();
  }

  if (frameIndex !== frameCount) {
    throw new Error(`源视频解码帧数不足：${frameIndex}/${frameCount}`);
  }
}

async function encodeSeekedVideoFrames({
  video,
  canvasSource,
  frameCount,
  frameDuration,
  fps,
  sourceDuration,
  redrawFrame,
  onProgress
}: {
  video: HTMLVideoElement;
  canvasSource: CanvasSource;
  frameCount: number;
  frameDuration: number;
  fps: number;
  sourceDuration: number;
  redrawFrame?: () => void;
  onProgress?: (progress: number, message: string) => void;
}) {
  for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
    const timestamp = frameIndex * frameDuration;
    const sourceTime = Math.min(timestamp, Math.max(0, sourceDuration - frameDuration));
    await seekVideo(video, sourceTime);
    redrawFrame?.();
    await canvasSource.add(timestamp, frameDuration, { keyFrame: frameIndex % fps === 0 });

    if (frameIndex % 5 === 0 || frameIndex === frameCount - 1) {
      const videoProgress = (frameIndex + 1) / frameCount;
      onProgress?.(videoProgress * 0.98, `编码中 ${Math.round(videoProgress * 100)}%`);
      await yieldToBrowser();
    }
  }
}

function* targetSourceTimestamps(setup: VideoDecodeSetup, frameCount: number, frameDuration: number) {
  for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
    const outputTime = frameIndex * frameDuration;
    const sourceTime = Math.min(outputTime, Math.max(0, setup.duration - frameDuration));
    yield setup.firstTimestamp + sourceTime;
  }
}

async function prepareAudioCopy(
  sourceFile: File | undefined,
  output: Output,
  outputDuration: number
): Promise<{ setup?: AudioCopySetup; warning?: string }> {
  if (!sourceFile) {
    return { warning: "没有保留原始视频文件" };
  }

  const input = new Input({
    formats: [MP4, QTFF],
    source: new BlobSource(sourceFile)
  });

  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) {
      input.dispose();
      return { warning: "原视频没有音轨" };
    }

    const codec = await track.getCodec();
    if (!codec) {
      input.dispose();
      return { warning: "无法识别原视频音频编码" };
    }

    if (!output.format.getSupportedAudioCodecs().includes(codec)) {
      input.dispose();
      return { warning: `MP4 输出暂不支持原音频编码 ${codec}` };
    }

    const startTimestamp = await track.getFirstTimestamp();
    const sink = new EncodedPacketSink(track);
    const packets: EncodedPacket[] = [];

    for await (const packet of sink.packets()) {
      if (packet.timestamp >= startTimestamp + outputDuration) {
        break;
      }

      const timestamp = packet.timestamp - startTimestamp;
      if (timestamp + packet.duration <= 0) {
        continue;
      }

      packets.push(packet.clone({ timestamp: Math.max(0, timestamp) }));
    }

    if (packets.length === 0) {
      input.dispose();
      return { warning: "原视频音轨没有可复制的音频包" };
    }

    const decoderConfig = await track.getDecoderConfig();
    const setup = {
      setup: {
        source: new EncodedAudioPacketSource(codec),
        packets,
        decoderConfig: decoderConfig ?? undefined
      }
    };
    input.dispose();
    return setup;
  } catch (error) {
    input.dispose();
    return { warning: audioWarningMessage(error) };
  }
}

async function copyAudioPackets(
  setup: AudioCopySetup | undefined,
  onProgress?: (progress: number, message: string) => void
): Promise<AudioCopyResult> {
  if (!setup) {
    return { hasAudio: false };
  }

  try {
    onProgress?.(0.99, "复制原音频...");
    const meta: EncodedAudioChunkMetadata = { decoderConfig: setup.decoderConfig };

    for (let packetIndex = 0; packetIndex < setup.packets.length; packetIndex++) {
      await setup.source.add(
        setup.packets[packetIndex],
        packetIndex === 0 ? meta : undefined
      );

      if (packetIndex % 100 === 0) {
        await yieldToBrowser();
      }
    }

    setup.source.close();
    return { hasAudio: true };
  } catch (error) {
    setup.source.close();
    throw error;
  }
}

function audioWarningMessage(error: unknown) {
  if (error instanceof Error) {
    return `原音频复制失败：${error.message}`;
  }
  return `原音频复制失败：${String(error)}`;
}

function videoDecodeWarningMessage(error: unknown) {
  if (error instanceof Error) {
    return `原视频解码失败：${error.message}`;
  }
  return `原视频解码失败：${String(error)}`;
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

function waitForVideoData(video: HTMLVideoElement) {
  return new Promise<void>((resolve, reject) => {
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      resolve();
      return;
    }

    const handleLoadedData = () => {
      cleanup();
      resolve();
    };
    const handleError = () => {
      cleanup();
      reject(video.error || new Error("视频数据加载失败。"));
    };
    const cleanup = () => {
      video.removeEventListener("loadeddata", handleLoadedData);
      video.removeEventListener("canplay", handleLoadedData);
      video.removeEventListener("error", handleError);
    };

    video.addEventListener("loadeddata", handleLoadedData, { once: true });
    video.addEventListener("canplay", handleLoadedData, { once: true });
    video.addEventListener("error", handleError, { once: true });
  });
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

    if (Math.abs(video.currentTime - target) < 0.001 && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      resolve();
      return;
    }

    video.addEventListener("seeked", handleSeeked, { once: true });
    video.addEventListener("error", handleError, { once: true });
    video.currentTime = target;
  });
}

function yieldToBrowser() {
  return new Promise<void>((resolve) => window.setTimeout(resolve, 0));
}
