import type { CollectionEntry } from "astro:content";

// The writings as stations on an FM dial, shown under each writing's title
// (components/Frequency.astro). Stations sit on the odd tenths from 87.9 to 107.9, as they do in North America.
export const BAND = { low: 87.9, high: 107.9 };
const CHANNELS = 100; // 87.9, 88.1, … 107.9
// Closer than this and two stations would bleed into each other.
const SPACING = 0.8;

export type Station = {
  slug: string;
  title: string;
  shortTitle: string;
  description?: string;
  publishedAt?: Date;
  frequency: number;
  minutes: number;
  preset: number; // 1 for the first writing, and so on
};

// Words in the prose, leaving out the imports and the JSX around figures.
export function wordCount(body = "") {
  return body
    .replace(/^import .*$/gm, "")
    .replace(/<[^>]+>/g, " ")
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

function hash(key: string) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

const channel = (k: number) =>
  Math.round((BAND.low + 0.2 * (((k % CHANNELS) + CHANNELS) % CHANNELS)) * 10) /
  10;

// Every writing gets its own frequency from its slug. Older writings claim
// theirs first and newer ones step clear of them, so a station never moves
// once it's on air.
export function tune(entries: CollectionEntry<"writings">[]): Station[] {
  const taken: number[] = [];
  return [...entries]
    .sort(
      (a, b) =>
        (a.data.publishedAt?.getTime() ?? 0) -
        (b.data.publishedAt?.getTime() ?? 0),
    )
    .map((entry, i) => {
      let k = hash(entry.id) % CHANNELS;
      for (let tries = 0; tries < CHANNELS; tries++, k += 7) {
        const f = channel(k);
        if (taken.every((t) => Math.abs(t - f) >= SPACING)) break;
      }
      const frequency = channel(k);
      taken.push(frequency);
      return {
        slug: entry.id,
        title: entry.data.title,
        shortTitle: entry.data.shortTitle ?? entry.data.title,
        description: entry.data.description,
        publishedAt: entry.data.publishedAt,
        frequency,
        minutes: Math.max(1, Math.round(wordCount(entry.body) / 230)),
        preset: i + 1,
      };
    });
}

// The dial's printed scale, a little wider than the band so the end
// stations don't sit on its edges.
export const DIAL = { low: 87.5, high: 108.5 };

// Where a frequency falls along the dial, 0 at the low end to 1 at the high.
export const position = (frequency: number) =>
  (frequency - DIAL.low) / (DIAL.high - DIAL.low);
