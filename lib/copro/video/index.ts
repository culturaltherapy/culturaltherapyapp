"use client";
// Picks the video engine. Today only Zoom; when usage passes about 24,000
// participant-minutes a month, add createLivekitEngine here and let the
// video-token function's `engine` field choose between them.

import type { VideoEngine } from "./types";

export type { VideoEngine } from "./types";
export * from "./types";

export async function createVideoEngine(engine: string): Promise<VideoEngine> {
  if (engine === "zoom") {
    const { createZoomEngine } = await import("./zoomEngine");
    return createZoomEngine();
  }
  throw new Error(`Video engine "${engine}" isn't available yet.`);
}
