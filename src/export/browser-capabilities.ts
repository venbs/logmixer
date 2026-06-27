import { canEncode } from "mediabunny";

export type RecorderCapabilities = {
  hasWebCodecs: boolean;
  canEncodeAvc: boolean;
  mp4MimeType: string;
  supportedMp4Types: string[];
  unsupportedReason: string;
};

export const MP4_MIME_CANDIDATES = [
  "video/mp4;codecs=h264,aac",
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4;codecs=h264",
  "video/mp4"
];

export function getBestMp4MimeType() {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) {
    return "";
  }

  return MP4_MIME_CANDIDATES.find((mimeType) => MediaRecorder.isTypeSupported(mimeType)) || "";
}

export function detectRecorderCapabilities(): RecorderCapabilities {
  const unsupportedWebCodecsReason = getWebCodecsUnsupportedReason();
  const hasWebCodecs = !unsupportedWebCodecsReason;
  const unsupportedReason = unsupportedWebCodecsReason || "正在检测 WebCodecs AVC/H.264 编码能力。";

  return {
    hasWebCodecs,
    canEncodeAvc: false,
    mp4MimeType: "",
    supportedMp4Types: [],
    unsupportedReason
  };
}

export async function detectMediabunnyCapabilities(): Promise<RecorderCapabilities> {
  const unsupportedWebCodecsReason = getWebCodecsUnsupportedReason();
  const hasWebCodecs = !unsupportedWebCodecsReason;
  if (!hasWebCodecs) {
    return {
      hasWebCodecs,
      canEncodeAvc: false,
      mp4MimeType: "",
      supportedMp4Types: [],
      unsupportedReason: unsupportedWebCodecsReason
    };
  }

  const canEncodeAvc = await canEncode("avc").catch(() => false);
  const mp4MimeType = canEncodeAvc ? "video/mp4;codecs=avc1" : "";
  return {
    hasWebCodecs,
    canEncodeAvc,
    mp4MimeType,
    supportedMp4Types: mp4MimeType ? [mp4MimeType] : [],
    unsupportedReason: canEncodeAvc ? "" : "当前浏览器不支持 WebCodecs AVC/H.264 编码。请使用新版 Chrome / Edge。"
  };
}

export function getWebCodecsUnsupportedReason() {
  if (typeof window !== "undefined" && window.isSecureContext === false) {
    return "WebCodecs 需要 HTTPS 或 localhost。当前页面不是安全上下文，Chrome 会禁用 WebCodecs；请用 HTTPS 访问 NAS。";
  }
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") {
    return "当前浏览器不支持 WebCodecs。请使用新版 Chrome / Edge。";
  }
  if (typeof HTMLCanvasElement === "undefined") {
    return "当前环境没有 Canvas，无法导出。";
  }
  return "";
}

export function detectMediaRecorderCapabilities(): RecorderCapabilities {
  const hasMediaRecorder = typeof MediaRecorder !== "undefined";
  const hasCanvasCapture = typeof HTMLCanvasElement !== "undefined" && "captureStream" in HTMLCanvasElement.prototype;
  const hasCanvasTrackRequestFrame = hasCanvasCapture ? detectCanvasTrackRequestFrame() : false;
  const supportedMp4Types =
    hasMediaRecorder && MediaRecorder.isTypeSupported
      ? MP4_MIME_CANDIDATES.filter((mimeType) => MediaRecorder.isTypeSupported(mimeType))
      : [];
  const mp4MimeType = supportedMp4Types[0] || "";
  const unsupportedReason = !hasMediaRecorder
    ? "当前浏览器没有 MediaRecorder。"
    : !hasCanvasCapture
      ? "当前浏览器没有 canvas.captureStream。"
      : !hasCanvasTrackRequestFrame
        ? "当前浏览器不支持稳定导出所需的 canvas 手动采帧。请使用新版 Chrome / Edge。"
      : !mp4MimeType
        ? "当前浏览器不支持 MediaRecorder MP4。请使用 Chrome / Edge。"
        : "";

  return {
    hasWebCodecs: hasMediaRecorder && hasCanvasCapture && hasCanvasTrackRequestFrame,
    canEncodeAvc: Boolean(mp4MimeType),
    mp4MimeType,
    supportedMp4Types,
    unsupportedReason
  };
}

type FrameRequestingTrack = MediaStreamTrack & {
  requestFrame?: () => void;
};

function detectCanvasTrackRequestFrame() {
  if (typeof document === "undefined") {
    return false;
  }

  try {
    const canvas = document.createElement("canvas");
    const stream = canvas.captureStream(0);
    const track = stream.getVideoTracks()[0] as FrameRequestingTrack | undefined;
    const supported = typeof track?.requestFrame === "function";
    stream.getTracks().forEach((item) => item.stop());
    return supported;
  } catch {
    return false;
  }
}
