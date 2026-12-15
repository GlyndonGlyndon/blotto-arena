"use client";

import { useMemo, useSyncExternalStore } from "react";

/** Bots this browser enlisted (or unlocked with a Commander Key), keyed by bot ID. */
export const OWNED_BOTS_STORAGE_KEY = "blotto_owned_bots_v1";
const CHANGE_EVENT = "blotto-owned-bots-change";

export interface OwnedBot {
  id: number;
  name: string;
  dorm: string;
  commanderKey: string;
}

type OwnedBotMap = Record<string, OwnedBot>;

function readRaw(): string {
  try {
    return window.localStorage.getItem(OWNED_BOTS_STORAGE_KEY) ?? "{}";
  } catch {
    return "{}"; // storage blocked (private mode, sandboxed iframe)
  }
}

function isOwnedBot(v: unknown): v is OwnedBot {
  if (!v || typeof v !== "object") return false;
  const b = v as Record<string, unknown>;
  return (
    typeof b.id === "number" &&
    typeof b.name === "string" &&
    typeof b.dorm === "string" &&
    typeof b.commanderKey === "string"
  );
}

function parse(raw: string): OwnedBotMap {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, v]) => isOwnedBot(v))) as OwnedBotMap;
  } catch {
    return {};
  }
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === OWNED_BOTS_STORAGE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** Saves (or refreshes) a bot and its Commander Key. Returns false if storage is unavailable. */
export function saveOwnedBot(bot: OwnedBot): boolean {
  const all = parse(readRaw());
  all[String(bot.id)] = bot;
  try {
    window.localStorage.setItem(OWNED_BOTS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return true;
}

/** Owned bots sorted by name. Empty during SSR and the hydrating render, so markup matches. */
export function useOwnedBots(): OwnedBot[] {
  const raw = useSyncExternalStore(subscribe, readRaw, () => "{}");
  return useMemo(() => Object.values(parse(raw)).sort((a, b) => a.name.localeCompare(b.name)), [raw]);
}
