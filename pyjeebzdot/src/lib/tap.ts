// The NFC card (pages/t.astro). The card is an NTAG213/215/216 with its UID
// mirror and NFC counter mirror turned on: every time a phone reads it, the
// chip writes its 7-byte serial number and its 24-bit read counter into the
// link it hands over, as 21 characters of hex —
//
//   https://pyjeebz.com/t?m=04A31F2A5B6C80x00002F
//                           └──── UID ────┘ └count┘
//
// Only the chip can move the counter, and it never repeats, so a count this
// site hasn't seen before means a phone was just held to the card, and one it
// has seen means the link was copied or forwarded. It isn't cryptography (an
// NTAG21x can be cloned, and a count can be made up), but it's plenty for a
// business card. Any unseen count is fresh, not only ones past the highest
// seen, so one made-up high count can't turn every real tap after it away.
//
// Whoever opens a fresh count gets a signed cookie for a week: reloading the
// page is still theirs, and it's their pass to sign the guestbook wall
// straight from the tap (once per tap), marked "met in person".

import type { AstroCookies } from "astro";
import { createHmac, timingSafeEqual } from "node:crypto";
import { NFC_CARDS, SESSION_SECRET } from "astro:env/server";
import { db } from "./db";
import { cookieOptions } from "./session";

export type TapStatus =
  // A count no one has opened: someone's holding the card right now.
  | "fresh"
  // A count this browser opened first (a reload, or coming back later).
  | "yours"
  // A count someone else already opened: a forwarded link.
  | "replay"
  // A well-formed tap from a card that isn't one of mine (NFC_CARDS).
  | "stranger"
  // No tap in the link: typed in, or the card's mirror is off.
  | "none"
  // No database to check the count against.
  | "offline";

export type Tap = {
  status: TapStatus;
  uid: string | null;
  counter: number | null;
  // When this count was first opened, for "yours" and "replay".
  seenAt: string | null;
  // Tapped the card within the week, so a signature counts as met in person.
  met: boolean;
  // The signature this tap already put on the wall, if any.
  signedId: number | null;
};

const MIRROR = /([0-9A-F]{14})x([0-9A-F]{6})/i;
const COOKIE = "nfc_tap";
const MAX_AGE = 60 * 60 * 24 * 7; // a week

// Optional allowlist: comma-separated UIDs of my own cards.
const cards = NFC_CARDS
  ? new Set(NFC_CARDS.split(",").map((uid) => uid.trim().toUpperCase()))
  : null;

// The mirrored UID and count, wherever in the query string they landed (the
// parameter name is whatever the card was written with).
export function parseMirror(search: string) {
  let query = search;
  try {
    query = decodeURIComponent(search);
  } catch {}
  const match = MIRROR.exec(query);
  if (!match) return null;
  return { uid: match[1].toUpperCase(), counter: parseInt(match[2], 16) };
}

// Domain-separated from the guestbook session's signature.
const mac = (data: string) =>
  createHmac("sha256", SESSION_SECRET!)
    .update(`tap:${data}`)
    .digest("base64url");

function setTapCookie(cookies: AstroCookies, uid: string, counter: number) {
  if (!SESSION_SECRET) return;
  const data = `${uid}.${counter}.${Date.now() + MAX_AGE * 1000}`;
  cookies.set(COOKIE, `${data}.${mac(data)}`, cookieOptions(MAX_AGE));
}

// The tap this browser opened in the last week, or null.
export function heldTap(cookies: AstroCookies) {
  if (!SESSION_SECRET) return null;
  const parts = cookies.get(COOKIE)?.value.split(".") ?? [];
  if (parts.length !== 4) return null;
  const [uid, counter, exp, signature] = parts;
  const expected = Buffer.from(mac(`${uid}.${counter}.${exp}`));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  if (Number(exp) < Date.now()) return null;
  return { uid, counter: Number(counter) };
}

export async function checkTap(url: URL, cookies: AstroCookies): Promise<Tap> {
  const mirror = parseMirror(url.search);
  const held = heldTap(cookies);
  const tap: Tap = {
    status: "none",
    uid: mirror?.uid ?? null,
    counter: mirror?.counter ?? null,
    seenAt: null,
    met: held !== null,
    signedId: null,
  };
  if (!mirror) return tap;
  if (cards && !cards.has(mirror.uid)) return { ...tap, status: "stranger" };

  const sql = db();
  if (!sql) return { ...tap, status: "offline" };

  const { uid, counter } = mirror;
  try {
    // Record the count if it's new; either way, say when it was first opened.
    const [row] = await sql<
      { fresh: boolean; seen_at: Date | null; signed_id: string | null }[]
    >`
      with added as (
        insert into taps (uid, counter)
        values (${uid}::text, ${counter}::int)
        on conflict do nothing
        returning tapped_at
      )
      select
        exists (select 1 from added) as fresh,
        (select tapped_at from taps
          where uid = ${uid}::text and counter = ${counter}::int) as seen_at,
        (select id from signatures
          where tap_uid = ${uid}::text and tap_counter = ${counter}::int
            and not hidden) as signed_id
    `;

    if (row.fresh) {
      setTapCookie(cookies, uid, counter);
      return { ...tap, status: "fresh", met: Boolean(SESSION_SECRET) };
    }
    const seenAt = row.seen_at?.toISOString() ?? null;
    if (held?.uid === uid && held.counter === counter) {
      const signedId = row.signed_id === null ? null : Number(row.signed_id);
      return { ...tap, status: "yours", seenAt, signedId };
    }
    return { ...tap, status: "replay", seenAt };
  } catch (error) {
    console.error("tap check failed", error);
    return { ...tap, status: "offline" };
  }
}
