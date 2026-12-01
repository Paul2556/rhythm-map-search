import { NextResponse } from "next/server";
import { listDownloadedMaps } from "@/lib/game/mapsStore";

export async function GET() {
  return NextResponse.json({ maps: listDownloadedMaps() });
}
