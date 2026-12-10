import process from "node:process";
import { createClient } from "@supabase/supabase-js";
import { DEFAULT_INK } from "../src/lib/wall/constants.ts";

const SEED_ROW_COUNT = 60;
const SEED_SKIP_THRESHOLD = 20;
const SEED_RNG_SEED = 20261210;
const POINT_MIN = 0.05;
const POINT_MAX = 0.95;

const HANDLE_WORDS: readonly string[] = [
  "MapleRaccoon",
  "QueenStQueen",
  "DistilleryDuck",
  "KensingtonKoala",
  "BloorBiker",
  "TrilliumTiger",
  "LeslievilleLynx",
  "HarbourHeron",
  "YongeYeti",
  "GulchGull",
];

type Rng = () => number;
type StrokeWidth = 0 | 1 | 2;

interface Stroke {
  c: string;
  w: StrokeWidth;
  pts: number[];
}

interface ContributionRow {
  auth_uid: string;
  name: string;
  linkedin_url: string | null;
  x_handle: string | null;
  kind: "stroke";
  strokes: Stroke[];
  storage_path: null;
  status: "visible";
}

function require_env(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") {
    console.error(`Missing required environment variable: ${name}`);
    console.error("Export it before running, using the same value the Next.js app reads.");
    process.exit(1);
  }
  return value;
}

function make_rng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp_coord(value: number): number {
  return Math.min(POINT_MAX, Math.max(POINT_MIN, value));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function build_squiggle(rng: Rng): number[] {
  const point_count = 6 + Math.floor(rng() * 9);
  let x = POINT_MIN + rng() * (POINT_MAX - POINT_MIN);
  let y = POINT_MIN + rng() * (POINT_MAX - POINT_MIN);
  let heading = rng() * Math.PI * 2;
  const coords: number[] = [x, y];

  for (let i = 1; i < point_count; i++) {
    heading += (rng() - 0.5) * 1.7;
    const step = 0.05 + rng() * 0.09;
    x = clamp_coord(x + Math.cos(heading) * step);
    y = clamp_coord(y + Math.sin(heading) * step);
    if (x <= POINT_MIN || x >= POINT_MAX) {
      heading = Math.PI - heading;
    }
    if (y <= POINT_MIN || y >= POINT_MAX) {
      heading = -heading;
    }
    coords.push(x, y);
  }

  for (let i = 1; i < point_count - 1; i++) {
    const base = i * 2;
    coords[base] = clamp_coord(0.25 * coords[base - 2] + 0.5 * coords[base] + 0.25 * coords[base + 2]);
    coords[base + 1] = clamp_coord(
      0.25 * coords[base - 1] + 0.5 * coords[base + 1] + 0.25 * coords[base + 3],
    );
  }

  return coords.map(round3);
}

function make_handle(rng: Rng, index: number): string {
  const word = HANDLE_WORDS[Math.floor(rng() * HANDLE_WORDS.length)];
  const number = String((index * 13 + 7) % 100).padStart(2, "0");
  return `${word}-${number}`;
}

function build_rows(rng: Rng, auth_uid: string): ContributionRow[] {
  const rows: ContributionRow[] = [];

  for (let i = 0; i < SEED_ROW_COUNT; i++) {
    const strokes: Stroke[] = [];
    const stroke_count = 1 + Math.floor(rng() * 3);
    for (let s = 0; s < stroke_count; s++) {
      strokes.push({
        c: DEFAULT_INK,
        w: Math.floor(rng() * 3) as StrokeWidth,
        pts: build_squiggle(rng),
      });
    }

    rows.push({
      auth_uid,
      name: make_handle(rng, i),
      linkedin_url: null,
      x_handle: null,
      kind: "stroke",
      strokes,
      storage_path: null,
      status: "visible",
    });
  }

  return rows;
}

const url = require_env("NEXT_PUBLIC_SUPABASE_URL");
const key = require_env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");

const client = createClient(url, key);

const auth_result = await client.auth.signInAnonymously();
if (auth_result.error !== null || auth_result.data.session === null) {
  throw new Error(
    `anonymous sign-in failed: ${auth_result.error?.message ?? "no session returned"}`,
  );
}
const auth_uid = auth_result.data.session.user.id;

const count_result = await client
  .from("contributions")
  .select("id", { count: "exact", head: true });
if (count_result.error !== null) {
  throw new Error(`contributions count failed: ${count_result.error.message}`);
}
const existing_count = count_result.count ?? 0;

if (existing_count >= SEED_SKIP_THRESHOLD) {
  console.log(`seed not needed: ${existing_count} contributions already present`);
  process.exit(0);
}

const rows = build_rows(make_rng(SEED_RNG_SEED), auth_uid);

const insert_result = await client.from("contributions").insert(rows);
if (insert_result.error !== null) {
  throw new Error(`contributions insert failed: ${insert_result.error.message}`);
}

const state_row = await client.from("wall_state").select("id").eq("id", 1).maybeSingle();
if (state_row.error !== null) {
  throw new Error(`wall_state check failed: ${state_row.error.message}`);
}
if (state_row.data === null) {
  const state_insert = await client
    .from("wall_state")
    .upsert({ id: 1 }, { onConflict: "id", ignoreDuplicates: true })
    .select("id")
    .maybeSingle();
  if (state_insert.error !== null) {
    throw new Error(`wall_state insert failed: ${state_insert.error.message}`);
  }
  console.log("wall_state row created");
} else {
  console.log("wall_state row present");
}

const after_result = await client
  .from("contributions")
  .select("id", { count: "exact", head: true });
if (after_result.error !== null) {
  throw new Error(`contributions recount failed: ${after_result.error.message}`);
}
const total_count = after_result.count ?? existing_count + rows.length;

console.log(`rows inserted: ${rows.length}`);
console.log(`total contributions after: ${total_count}`);
console.log(
  "run again after wiping the database; safe to skip when the wall already has content",
);

process.exit(0);
