import type { VideoMetadata } from "../app/state";

export function createVideoUrl(file: File) {
  return URL.createObjectURL(file);
}

export function readVideoMetadata(video: HTMLVideoElement): VideoMetadata {
  return {
    duration: Number.isFinite(video.duration) ? video.duration : 0,
    width: video.videoWidth || 1280,
    height: video.videoHeight || 720
  };
}

export function isLikelyBrowserVideo(file: File) {
  const name = file.name.toLowerCase();
  return (
    file.type.startsWith("video/") ||
    name.endsWith(".mp4") ||
    name.endsWith(".mov") ||
    name.endsWith(".m4v")
  );
}
