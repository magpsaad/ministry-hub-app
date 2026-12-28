import { createHash, randomUUID } from "node:crypto";
import { cookies } from "next/headers";

/** Youth Feedback's one-night marker (migration 0139): a random value kept
 * on the phone for 12 hours, so a second try the same night replaces the
 * first. The database only gets its fingerprint; it isn't tied to a name,
 * a check-in or an account, and next week it's a different one. */
const COOKIE = "mh_feedback";

export async function nightDeviceHash(token: string): Promise<string> {
  const store = await cookies();
  let marker = store.get(COOKIE)?.value;
  if (!marker || !/^[0-9a-f-]{36}$/.test(marker)) {
    marker = randomUUID();
    store.set(COOKIE, marker, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/rate",
      maxAge: 12 * 60 * 60,
    });
  }
  return createHash("sha256").update(`${marker}|${token}`).digest("hex");
}
