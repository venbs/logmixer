import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_PROJECT, type ExportState, type Rf2AeProject, type VideoMetadata } from "./state";
import { detectMediabunnyCapabilities, detectRecorderCapabilities, type RecorderCapabilities } from "../export/browser-capabilities";
import { downloadBlob, exportCanvasWithMediabunny } from "../export/mediabunny-export";
import type { RfFlightSample, RfParsedLog } from "../parser/rf2ae-data";
import { parseBblFile, sampleFlight } from "../parser/rf2ae-data";
import { createVideoUrl, isLikelyBrowserVideo } from "../video/video-file";
import { PreviewCanvas, type PreviewCanvasHandle } from "../ui/PreviewCanvas";
import { Sidebar } from "../ui/Sidebar";

export function App() {
  const [project, setProject] = useState<Rf2AeProject>(DEFAULT_PROJECT);
  const [videoUrl, setVideoUrl] = useState("");
  const [videoMetadata, setVideoMetadata] = useState<VideoMetadata | null>(null);
  const [parsedLog, setParsedLog] = useState<RfParsedLog | null>(null);
  const [sample, setSample] = useState<RfFlightSample | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [status, setStatus] = useState("选择本地视频和 .BBL 日志开始。");
  const [capabilities, setCapabilities] = useState<RecorderCapabilities>(() => ({
    hasWebCodecs: false,
    canEncodeAvc: false,
    mp4MimeType: "",
    supportedMp4Types: [],
    unsupportedReason: "正在检测 WebCodecs 导出能力。"
  }));
  const [exportState, setExportState] = useState<ExportState>({
    active: false,
    progress: 0,
    message: ""
  });
  const previewRef = useRef<PreviewCanvasHandle | null>(null);
  const videoUrlRef = useRef("");
  const videoFileRef = useRef<File | null>(null);
  const logoUrlRef = useRef("");

  useEffect(() => {
    let cancelled = false;
    setCapabilities(detectRecorderCapabilities());
    detectMediabunnyCapabilities()
      .then((nextCapabilities) => {
        if (!cancelled) {
          setCapabilities(nextCapabilities);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setCapabilities((current) => ({
            ...current,
            unsupportedReason: error instanceof Error ? error.message : String(error)
          }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!parsedLog) {
      setSample(null);
      return;
    }
    const summary = parsedLog.summaries[project.selectedFlightIndex];
    if (!summary?.ok) {
      setSample(null);
      setStatus(summary?.error || "当前 flight 无法解析。");
      return;
    }
    try {
      const nextSample = sampleFlight(parsedLog, project.selectedFlightIndex, project.videoFps);
      setSample(nextSample);
      setStatus(
        `Flight #${project.selectedFlightIndex + 1} 已采样：${nextSample.durationSec.toFixed(2)}s，${nextSample.channelNames.length} 个通道。`
      );
    } catch (error) {
      setSample(null);
      setStatus(error instanceof Error ? error.message : String(error));
    }
  }, [parsedLog, project.selectedFlightIndex, project.videoFps]);

  useEffect(() => {
    return () => {
      if (videoUrlRef.current) {
        URL.revokeObjectURL(videoUrlRef.current);
      }
      if (logoUrlRef.current) {
        URL.revokeObjectURL(logoUrlRef.current);
      }
    };
  }, []);

  const projectWithLiveLogo = useMemo(() => project, [project]);

  const handleProjectChange = (nextProject: Rf2AeProject) => {
    setProject(nextProject);
  };

  const handleVideoFile = (file: File) => {
    if (!isLikelyBrowserVideo(file)) {
      setStatus("请选择浏览器可读取的 MP4 / MOV / M4V 视频。");
      return;
    }
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
    }
    const url = createVideoUrl(file);
    videoUrlRef.current = url;
    videoFileRef.current = file;
    setVideoUrl(url);
    setVideoMetadata(null);
    setCurrentTime(0);
    setProject((current) => ({ ...current, videoFileName: file.name }));
    setStatus(`视频已选择：${file.name}`);
  };

  const handleLogFile = async (file: File) => {
    try {
      setStatus(`正在解析 ${file.name}...`);
      const parsed = await parseBblFile(file);
      const firstOk = parsed.summaries.find((summary) => summary.ok);
      setParsedLog(parsed);
      setProject((current) => ({
        ...current,
        logFileName: file.name,
        selectedFlightIndex: firstOk?.index ?? 0
      }));
      setStatus(`日志已解析：${parsed.summaries.length} 段 flight。`);
    } catch (error) {
      setParsedLog(null);
      setSample(null);
      setStatus(error instanceof Error ? error.message : String(error));
    }
  };

  const handleLogoFile = (file: File) => {
    if (logoUrlRef.current) {
      URL.revokeObjectURL(logoUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    logoUrlRef.current = url;
    setProject((current) => ({ ...current, logoUrl: url }));
    setStatus(`Logo 已加载：${file.name}`);
  };

  const handleLogoClear = () => {
    if (logoUrlRef.current) {
      URL.revokeObjectURL(logoUrlRef.current);
      logoUrlRef.current = "";
    }
    setProject((current) => ({ ...current, logoUrl: "" }));
    setStatus("Logo 已清除。");
  };

  const handleVideoMetadata = (metadata: VideoMetadata) => {
    setVideoMetadata(metadata);
    setProject((current) => ({ ...current, videoFps: current.exportFps }));
  };

  const handleExport = async () => {
    const canvas = previewRef.current?.canvas;
    const video = previewRef.current?.video;
    if (!canvas || !video || !sample || !videoMetadata) {
      setStatus("请先加载视频和 BBL 日志。");
      return;
    }

    setExportState({ active: true, progress: 0, message: "准备导出" });
    try {
      const result = await exportCanvasWithMediabunny({
        canvas,
        video,
        sourceFile: videoFileRef.current ?? undefined,
        fps: project.exportFps,
        bitrateMbps: project.exportBitrateMbps,
        redrawFrame: () => previewRef.current?.redraw(),
        renderFrame: (sourceImage, videoTime) => previewRef.current?.redrawSourceFrame(sourceImage, videoTime),
        onProgress: (progress, message) => {
          setExportState({ active: true, progress, message });
        }
      });
      const outputName = outputFileName(project.videoFileName);
      downloadBlob(result.blob, outputName);
      const audioStatus = result.hasAudio
        ? "含原音频"
        : `无音频${result.audioWarning ? `：${result.audioWarning}` : ""}`;
      setStatus(`导出完成：${outputName} (${result.mimeType}，${audioStatus})`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setExportState({ active: false, progress: 0, message: "" });
    }
  };

  return (
    <main className="app-shell">
      <Sidebar
        project={projectWithLiveLogo}
        parsedLog={parsedLog}
        sample={sample}
        videoMetadata={videoMetadata}
        capabilities={capabilities}
        status={status}
        exportState={exportState}
        onProjectChange={handleProjectChange}
        onVideoFile={handleVideoFile}
        onLogFile={handleLogFile}
        onLogoFile={handleLogoFile}
        onLogoClear={handleLogoClear}
        onExport={handleExport}
      />
      <PreviewCanvas
        ref={previewRef}
        videoUrl={videoUrl}
        project={projectWithLiveLogo}
        sample={sample}
        currentTime={currentTime}
        logoUrl={project.logoUrl}
        disabled={exportState.active}
        exportProgress={exportState.progress}
        onVideoMetadata={handleVideoMetadata}
        onCurrentTime={setCurrentTime}
        onOffsetChange={(offsetSec) => setProject((current) => ({ ...current, offsetSec }))}
        onHudChange={(hud) => setProject((current) => ({ ...current, hud }))}
      />
    </main>
  );
}

function outputFileName(videoFileName: string) {
  const baseName = videoFileName ? videoFileName.replace(/\.[^.]+$/, "") : "log-mixer-export";
  return `${baseName}-log-mixer.mp4`;
}
