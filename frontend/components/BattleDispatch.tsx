"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { ActiveReplay } from "@/lib/api";
import { copyText } from "@/lib/clipboard";

const CASTLE_NAMES = [
  "Citadel I",
  "Citadel II",
  "Citadel III",
  "Citadel IV",
  "Citadel V",
];

interface BattleDispatchProps {
  replay: ActiveReplay;
  currentRoundIndex: number;
  onSelectRound: (index: number) => void;
  castleNames?: string[];
}

export default function BattleDispatch({
  replay,
  currentRoundIndex,
  onSelectRound,
  castleNames = CASTLE_NAMES,
}: BattleDispatchProps) {
  const { history } = replay;
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );
  const shareable = replay.mode === "ranked" && replay.matchId !== undefined;

  async function handleCopyLink() {
    if (replay.matchId === undefined) return;
    const ok = await copyText(`${window.location.origin}/match/${replay.matchId}`);
    setCopyState(ok ? "copied" : "failed");
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopyState("idle"), 2200);
  }

  // Cumulative score lead (positive = Bot A ahead, negative = Bot B ahead)
  const momentumPoints = useMemo(
    () =>
      history.reduce<number[]>((leads, r) => {
        leads.push((leads[leads.length - 1] ?? 0) + r.score_a - r.score_b);
        return leads;
      }, []),
    [history],
  );

  // Per-castle averages and win rates
  const castleStats = useMemo(() => {
    const count = history.length || 1;
    return castleNames.map((name, idx) => {
      let sumA = 0;
      let sumB = 0;
      let winsA = 0;
      let winsB = 0;
      for (const r of history) {
        const a = r.alloc_a[idx] ?? 0;
        const b = r.alloc_b[idx] ?? 0;
        sumA += a;
        sumB += b;
        if (a > b) winsA++;
        else if (b > a) winsB++;
      }
      return {
        name,
        avgA: (sumA / count).toFixed(1),
        avgB: (sumB / count).toFixed(1),
        winPctA: Math.round((winsA / count) * 100),
        winPctB: Math.round((winsB / count) * 100),
      };
    });
  }, [history, castleNames]);

  // SVG sparkline geometry
  const width = 460;
  const height = 100;
  const padX = 8;
  const padY = 12;
  const maxAbs = Math.max(10, ...momentumPoints.map((v) => Math.abs(v)));
  const zeroY = height / 2;

  const polylineCoords = momentumPoints
    .map((val, i) => {
      const x =
        momentumPoints.length > 1
          ? padX + (i / (momentumPoints.length - 1)) * (width - padX * 2)
          : width / 2;
      const y = zeroY - (val / maxAbs) * (height / 2 - padY);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const activeX =
    momentumPoints.length > 1
      ? padX +
        (Math.min(currentRoundIndex, momentumPoints.length - 1) /
          (momentumPoints.length - 1)) *
          (width - padX * 2)
      : width / 2;
  const activeVal = momentumPoints[currentRoundIndex] ?? 0;
  const activeY = zeroY - (activeVal / maxAbs) * (height / 2 - padY);

  const sealText =
    replay.winner === "A"
      ? "VICTOIRE"
      : replay.winner === "B"
      ? "DÉFAITE"
      : "ARMISTICE";

  const sealBg =
    replay.winner === "A"
      ? "bg-[#8b1e24] border-[#5c1116]"
      : replay.winner === "B"
      ? "bg-[#1d3557] border-[#102036]"
      : "bg-[#6b5b45] border-[#423728]";

  // Simulations never carry Elo deltas; show a badge where ranked matches show delta pills.
  const isUnranked =
    replay.mode !== "ranked" && replay.elo_delta_a === undefined && replay.elo_delta_b === undefined;

  const formatDelta = (d?: number) => {
    if (d === undefined) return null;
    const sign = d > 0 ? "+" : "";
    const color = d > 0 ? "text-emerald-800" : d < 0 ? "text-[#8b1e24]" : "text-stone-600";
    return <span className={`ml-1.5 font-mono text-xs font-bold ${color}`}>({sign}{d.toFixed(1)} Elo)</span>;
  };

  return (
    <section className="rounded-sm border-2 border-[#c8b896] bg-[#f7f0dc] p-5 shadow-md text-[#2c241b]">
      {/* Header + Wax Seal */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#d6c7a5] pb-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#7a684e]">
            {replay.mode === "ranked"
              ? "Official Ranked Field Dispatch"
              : replay.blindSpar
              ? "Blind Sparring Field Dispatch"
              : "Sparring Field Dispatch"}
          </p>
          <h3 className="mt-1 font-serif text-xl font-bold">
            <span className="text-[#8b1e24]">{replay.botAName}</span>
            {formatDelta(replay.elo_delta_a)}
            <span className="mx-2 text-sm font-normal text-[#7a684e]">vs.</span>
            <span className="text-[#1d3557]">{replay.botBName}</span>
            {formatDelta(replay.elo_delta_b)}
            {isUnranked && (
              <span
                title="Practice match: no Elo or win/loss record changes"
                className="ml-3 inline-block -translate-y-0.5 rounded-sm border border-dashed border-[#9A6B26] bg-[#FBF7EB] px-2 py-0.5 align-middle font-mono text-[10px] font-bold tracking-[0.18em] text-[#9A6B26]"
              >
                UNRANKED SPAR
              </span>
            )}
          </h3>
          <p className="mt-1 text-sm text-[#5c4d3c]">
            Final Score: <strong className="text-[#8b1e24]">{replay.score_a}</strong> –{" "}
            <strong className="text-[#1d3557]">{replay.score_b}</strong> ({replay.rounds_played} rounds)
            {replay.forfeit_by && (
              <span className="ml-2 font-semibold text-[#8b1e24]">
                • Forfeit by {replay.forfeit_by}
                {replay.forfeit_reason ? ` (${replay.forfeit_reason})` : ""}
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-4">
        {shareable && (
          <div className="flex flex-col items-end gap-1">
            <button
              type="button"
              onClick={handleCopyLink}
              className="flex items-center gap-1.5 rounded-full border border-[#842020] bg-[#FBF7EB] px-3.5 py-1.5 text-xs font-bold tracking-wide text-[#842020] transition hover:bg-[#842020] hover:text-[#F6EBD4]"
            >
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                <path d="M6.5 9.5l3-3M7 4.5l1.2-1.2a2.5 2.5 0 013.5 3.5L10.5 8M9 11.5l-1.2 1.2a2.5 2.5 0 01-3.5-3.5L5.5 8" />
              </svg>
              {copyState === "copied" ? "Link Copied!" : "Copy Dispatch Link"}
            </button>
            <span role="status" className="font-mono text-[10px] text-[#6D5640]">
              {copyState === "failed"
                ? `Copy blocked — share /match/${replay.matchId}`
                : `Match #${replay.matchId}`}
            </span>
          </div>
        )}

        {/* Wax Seal */}
        <div
          className={`flex h-16 w-16 shrink-0 -rotate-6 items-center justify-center rounded-full border-4 ${sealBg} text-[#f7f0dc] shadow-inner transition-transform duration-300`}
        >
          <span className="text-[9px] font-bold tracking-[0.14em]">{sealText}</span>
        </div>
        </div>
      </div>

      {/* 100-Round Momentum Sparkline */}
      {history.length > 0 && (
        <div className="mt-4">
          <div className="mb-1 flex items-center justify-between text-xs text-[#6e5d47]">
            <span className="font-semibold uppercase tracking-wider">Campaign Momentum (Cumulative Lead)</span>
            <span>
              Round {currentRoundIndex + 1}:{" "}
              <strong className={activeVal >= 0 ? "text-[#8b1e24]" : "text-[#1d3557]"}>
                {activeVal > 0 ? `+${activeVal} A` : activeVal < 0 ? `+${Math.abs(activeVal)} B` : "Even"}
              </strong>
            </span>
          </div>

          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-24 w-full cursor-pointer rounded border border-[#dfd2b5] bg-[#fbf7eb]"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = (e.clientX - rect.left) / rect.width;
              const idx = Math.max(0, Math.min(history.length - 1, Math.round(ratio * (history.length - 1))));
              onSelectRound(idx);
            }}
          >
            {/* Zero equilibrium line */}
            <line
              x1={padX}
              y1={zeroY}
              x2={width - padX}
              y2={zeroY}
              stroke="#b8a686"
              strokeDasharray="4 4"
              strokeWidth="1"
            />
            {/* Momentum curve */}
            <polyline
              fill="none"
              stroke="#3b2f22"
              strokeWidth="2"
              points={polylineCoords}
            />
            {/* Current round marker */}
            <line
              x1={activeX}
              y1={padY}
              x2={activeX}
              y2={height - padY}
              stroke="#8b1e24"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            <circle
              cx={activeX}
              cy={activeY}
              r="4"
              fill={activeVal >= 0 ? "#8b1e24" : "#1d3557"}
              stroke="#fbf7eb"
              strokeWidth="1.5"
            />
          </svg>
        </div>
      )}

      {/* 5-Castle Telemetry Table */}
      {history.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#d6c7a5] text-[11px] uppercase tracking-wider text-[#7a684e]">
                <th className="py-1.5">Citadel</th>
                <th className="py-1.5 text-right text-[#8b1e24]">Avg Troops (A)</th>
                <th className="py-1.5 text-right text-[#1d3557]">Avg Troops (B)</th>
                <th className="py-1.5 text-right">Control (A / B)</th>
              </tr>
            </thead>
            <tbody>
              {castleStats.map((c) => (
                <tr key={c.name} className="border-b border-[#e8dec4] last:border-0">
                  <td className="py-1.5 font-serif font-medium">{c.name}</td>
                  <td className="py-1.5 text-right font-mono">{c.avgA}</td>
                  <td className="py-1.5 text-right font-mono">{c.avgB}</td>
                  <td className="py-1.5 text-right font-mono">
                    <span className="text-[#8b1e24]">{c.winPctA}%</span>
                    <span className="mx-1 text-[#9a886c]">/</span>
                    <span className="text-[#1d3557]">{c.winPctB}%</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
