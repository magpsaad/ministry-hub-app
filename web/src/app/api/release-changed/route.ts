import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { RELEASE_TAG, cachedLatestReleaseVersion } from "@/lib/ministry-cache";

/** Owner-requested (27 Dec 2026): the version number changes right away
 * however a release is added. The database calls this (POST) after any
 * change to app_releases (migration 0138), and the shared copy of the
 * version number is dropped; the next page open reads it afresh. The
 * console's own screen still clears it itself (releasesChanged()).
 *
 * Open to anyone on purpose, like /api/push/tick: all it can do is cause
 * one small re-read. GET says which version the app is showing now. */
const NO_STORE = { "Cache-Control": "no-store" };

export async function POST() {
  // expire: 0 -- the next read waits for the new number, never the old one.
  revalidateTag(RELEASE_TAG, { expire: 0 });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}

export async function GET() {
  return NextResponse.json({ version: await cachedLatestReleaseVersion() }, { headers: NO_STORE });
}
