import "./rf-parser-bundle.js";

export type RfSummary = {
  index: number;
  label: string;
  ok: boolean;
  error: string | null;
  minTimeUs: number | null;
  maxTimeUs: number | null;
  durationSec: number;
  firmwareType: string | null;
  firmwareVersion: string | null;
  craftName: string | null;
  availableChannels: string[];
  missingFields: string[];
};

export type RfFlightSample = {
  version: number;
  flightIndex: number;
  fps: number;
  durationSec: number;
  frameCount: number;
  minTimeUs: number;
  maxTimeUs: number;
  times: number[];
  channels: Record<string, number[]>;
  channelNames: string[];
  missingFields: string[];
  summary: RfSummary;
};

export type RfParsedLog = {
  summaries: RfSummary[];
  sampleFlight: (index: number, sampleRate: number) => RfFlightSample;
};

type Rf2AeParserApi = {
  parseBbl: (input: ArrayBuffer | Uint8Array) => RfParsedLog;
  channelSpecs: Array<{ name: string; source: string }>;
};

declare global {
  var RF2AEParser: Rf2AeParserApi | undefined;
  interface Window {
    RF2AEParser?: Rf2AeParserApi;
  }
}

function parserApi(): Rf2AeParserApi {
  const parser = globalThis.RF2AEParser;
  if (!parser) {
    throw new Error("RF2AE parser bundle is not loaded.");
  }
  return parser;
}

export async function parseBblFile(file: File): Promise<RfParsedLog> {
  const buffer = await file.arrayBuffer();
  return parserApi().parseBbl(buffer);
}

export function sampleFlight(parsedLog: RfParsedLog, index: number, fps: number) {
  return parsedLog.sampleFlight(index, fps);
}

export function getParserChannelNames() {
  return parserApi().channelSpecs.map((spec) => spec.name);
}
