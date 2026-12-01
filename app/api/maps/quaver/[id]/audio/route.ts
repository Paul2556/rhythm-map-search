import { NextRequest, NextResponse } from "next/server";
import path from "node:path";
import { findAudioFile } from "@/lib/game/mapsStore";
import { audioFileResponse } from "@/lib/game/audioResponse";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Guards the path.join inside findAudioFile against ids like "..".
  if (path.basename(id) !== id) return new NextResponse("Not found", { status: 404 });

  const filePath = findAudioFile("quaver", id);
  if (!filePath) return new NextResponse("Not found", { status: 404 });

  return audioFileResponse(req, filePath);
}
