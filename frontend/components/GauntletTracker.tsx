"use client";

import { Fragment, useMemo, useSyncExternalStore } from "react";
import type { HouseBot } from "@/lib/api";

export const GAUNTLET_STORAGE_KEY = "blotto_gauntlet_cleared_v1";
const CHANGE_EVENT = "blotto-gauntlet-change";

/** Known commanders in ascending difficulty, with a short tactical archetype. */
const TIER_META: Record<string, { archetype: string }> = {
  UniformBot: { archetype: "Even Line" },
  ProportionalBot: { archetype: "Weighted Column" },
  TopThreeRushBot: { archetype: "Grand Assault" },
  CounterAdaptiveBot: { archetype: "Adaptive Counterspy" },
  GrandMarshalBot: { archetype: "Classified Doctrine" },
};
const TIER_ORDER = Object.keys(TIER_META);
const NUMERALS = ["I", "II", "III", "IV", "V", "VI"];

// --- Persistent cleared-set store (localStorage, SSR-safe via useSyncExternalStore) ---

function readRaw(): string {
  try {
    return window.localStorage.getItem(GAUNTLET_STORAGE_KEY) ?? "[]";
  } catch {
    return "[]"; // storage blocked (private mode, sandboxed iframe)
  }
}

function parseCleared(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === GAUNTLET_STORAGE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** Marks a house commander defeated. Call after a simulation the student won outright. */
export function recordGauntletVictory(houseBotName: string) {
  const cleared = parseCleared(readRaw());
  if (cleared.includes(houseBotName)) return;
  try {
    window.localStorage.setItem(GAUNTLET_STORAGE_KEY, JSON.stringify([...cleared, houseBotName]));
  } catch {
    return;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function useClearedCommanders(): Set<string> {
  // The server snapshot is always "[]", so the first client render matches the SSR markup.
  const raw = useSyncExternalStore(subscribe, readRaw, () => "[]");
  return useMemo(() => new Set(parseCleared(raw)), [raw]);
}

// --- Component ---

interface GauntletTrackerProps {
  houseBots: HouseBot[];
  /** Name of the house bot currently targeted in the Workshop, if any. */
  activeTarget: string | null;
  onSelectTarget: (houseBotName: string) => void;
}

export default function GauntletTracker({ houseBots, activeTarget, onSelectTarget }: GauntletTrackerProps) {
  const cleared = useClearedCommanders();

  const tiers = useMemo(() => {
    const rank = (name: string) => {
      const i = TIER_ORDER.indexOf(name);
      return i === -1 ? TIER_ORDER.length : i;
    };
    return [...houseBots].sort((a, b) => rank(a.name) - rank(b.name)).slice(0, TIER_ORDER.length);
  }, [houseBots]);

  if (tiers.length === 0) return null;

  const clearedCount = tiers.filter((t) => cleared.has(t.name)).length;
  const complete = clearedCount === tiers.length;

  return (
    <section
      aria-labelledby="gauntlet-heading"
      className="parchment-folio rounded-[24px] px-5 py-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-3">
          <span className="font-script text-2xl leading-none text-[#842020]">Campagne</span>
          <h3 id="gauntlet-heading" className="text-sm font-bold text-[#2A1F16]">
            House Commander Gauntlet
          </h3>
        </div>
        <span className="font-mono text-xs text-[#6D5640]">
          {clearedCount}/{tiers.length} defeated
        </span>
      </div>

      <ol className="mt-3 flex items-start">
        {tiers.map((bot, i) => {
          const defeated = cleared.has(bot.name);
          const active = activeTarget === bot.name;
          const archetype = TIER_META[bot.name]?.archetype ?? "House Commander";
          const numeral = NUMERALS[i];
          return (
            <Fragment key={bot.name}>
              {i > 0 && (
                <li aria-hidden="true" className="mt-6 h-px min-w-1.5 flex-1 self-start">
                  <span
                    className={`block h-px w-full border-t-2 border-dashed ${
                      defeated && cleared.has(tiers[i - 1].name) ? "border-[#842020]/60" : "border-[#BFA883]"
                    }`}
                  />
                </li>
              )}
              <li className="flex w-14 shrink-0 flex-col items-center text-center sm:w-24">
                <button
                  type="button"
                  onClick={() => onSelectTarget(bot.name)}
                  aria-pressed={active}
                  aria-label={`Tier ${numeral}: ${bot.name}, ${archetype}. ${
                    defeated ? "Defeated." : "Undefeated."
                  } Select as sparring opponent.`}
                  title={bot.description}
                  className={`group relative flex h-12 w-12 items-center justify-center rounded-full border-2 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#842020] ${
                    defeated
                      ? "border-[#5C1116] bg-[#842020] text-[#F6EBD4] shadow-[inset_0_-3px_6px_rgba(0,0,0,0.3)] hover:bg-[#6E1A1A]"
                      : "border-[#A68B64] bg-[#EFE4CC] text-[#5A4634] shadow-[inset_0_-2px_4px_rgba(90,70,52,0.18)] hover:border-[#6D5640]"
                  } ${active ? "ring-2 ring-[#5A3A22] ring-offset-2 ring-offset-[#F7F0DC]" : ""}`}
                >
                  {/* Wax-seal scalloped rim */}
                  <svg viewBox="0 0 48 48" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
                    <circle
                      cx="24"
                      cy="24"
                      r="19"
                      fill="none"
                      stroke="currentColor"
                      strokeOpacity={defeated ? 0.45 : 0.3}
                      strokeWidth="1"
                      strokeDasharray="2 2.4"
                    />
                  </svg>
                  {defeated ? (
                    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M5 12.5l4.2 4.2L19 7" />
                    </svg>
                  ) : (
                    <span className="font-serif text-sm font-bold">{numeral}</span>
                  )}
                </button>
                <span className="mt-1.5 text-[10px] uppercase tracking-[0.15em] text-[#6D5640]">
                  Tier {numeral}
                </span>
                <span
                  className={`max-w-full truncate font-mono text-[11px] ${
                    active ? "font-bold text-[#5A3A22] underline decoration-[#5A3A22] underline-offset-2" : "text-[#2A1F16]"
                  }`}
                >
                  {bot.name.replace(/Bot$/, "")}
                </span>
                <span className="text-[10px] italic leading-tight text-[#6D5640]">{archetype}</span>
              </li>
            </Fragment>
          );
        })}
      </ol>

      {complete && (
        <div
          role="status"
          className="mt-3 flex items-center justify-center gap-3 border-t border-[#D6C7A5] pt-2.5 text-center"
        >
          <span className="font-script text-2xl leading-none text-[#842020]">Maréchal de Stanford</span>
          <span className="text-xs italic text-[#5A4634]">— All House Commanders Defeated</span>
        </div>
      )}
    </section>
  );
}
