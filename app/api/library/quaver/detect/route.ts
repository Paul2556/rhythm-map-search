import { NextResponse } from "next/server";
import { connection } from "next/server";
import { findQuaverSongsDir } from "@/lib/game/quaverLibrary";

/** Where the local Quaver install keeps its Songs, so the library works without the user typing a path. */
export async function GET() {
  // The answer depends on this machine's disk, so it must never be prerendered at build time.
  await connection();
  return NextResponse.json({ dir: findQuaverSongsDir() });
}
