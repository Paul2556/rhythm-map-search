import { NextRequest, NextResponse } from "next/server";
import { resolveLibraryAudio } from "@/lib/game/quaverLibrary";
import { audioFileResponse } from "@/lib/game/audioResponse";

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  const dir = req.nextUrl.searchParams.get("dir");
  if (!id || !dir) return new NextResponse("Missing id or dir", { status: 400 });

  const audioPath = resolveLibraryAudio(id, dir);
  if (!audioPath) return new NextResponse("Not found", { status: 404 });

  return audioFileResponse(req, audioPath);
}
