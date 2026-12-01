import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";

const CONTENT_TYPES: Record<string, string> = {
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
};

function streamFile(filePath: string, options?: { start: number; end: number }) {
  return Readable.toWeb(fs.createReadStream(filePath, options)) as ReadableStream<Uint8Array>;
}

/**
 * Streams an audio file instead of buffering it whole, honoring Range requests (so <audio> can start
 * playing and seek before the full file arrives) and an mtime-based ETag (so replays revalidate with a
 * 304 instead of re-sending the file).
 */
export function audioFileResponse(req: NextRequest, filePath: string): NextResponse {
  const stat = fs.statSync(filePath);
  const size = stat.size;
  const etag = `"${size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;

  const headers = new Headers({
    "Content-Type": CONTENT_TYPES[path.extname(filePath).toLowerCase()] ?? "audio/mpeg",
    "Accept-Ranges": "bytes",
    // Always revalidate (a local-library file can be edited in place), but the ETag makes that a cheap 304.
    "Cache-Control": "private, no-cache",
    ETag: etag,
  });

  if (req.headers.get("if-none-match") === etag) {
    return new NextResponse(null, { status: 304, headers });
  }

  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    let start: number;
    let end: number;
    if (range[1]) {
      start = Number(range[1]);
      end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    } else {
      // Suffix range, e.g. "bytes=-500" means the last 500 bytes.
      start = Math.max(size - Number(range[2]), 0);
      end = size - 1;
    }

    if (start >= size || start > end) {
      headers.set("Content-Range", `bytes */${size}`);
      return new NextResponse(null, { status: 416, headers });
    }

    headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
    headers.set("Content-Length", String(end - start + 1));
    return new NextResponse(streamFile(filePath, { start, end }), { status: 206, headers });
  }

  headers.set("Content-Length", String(size));
  return new NextResponse(streamFile(filePath), { headers });
}
