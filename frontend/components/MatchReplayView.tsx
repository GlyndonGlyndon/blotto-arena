"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import BattleDispatch from "@/components/BattleDispatch";
import CampusMap from "@/components/CampusMap";
import { ActiveReplay, api, ApiError, MatchRecord } from "@/lib/api";
import { useReplayPlayer } from "@/lib/useReplayPlayer";

const CASTLE_NAMES = ["The Oval", "Lake Lagunita", "Green Library", "Hoover Tower", "Main Quad"];

type LoadState =
  | { status: "loading" }
  | { status: "ready"; match: MatchRecord }
  | { status: "missing" }
  | { status: "error"; message: string };

function parseMatchId(raw: string): number | null {
  if (!/^\d{1,12}$/.test(raw)) return null;
  const id = Number(raw);
  return id > 0 ? id : null;
}

function toReplay(m: MatchRecord): ActiveReplay {
  return {
    mode: "ranked",
    matchId: m.match_id,
    botAName: m.bot_a_name ?? `Bot #${m.bot_a_id}`,
    botBName: m.bot_b_name ?? `Bot #${m.bot_b_id}`,
    winner: m.winner,
    score_a: m.score_a,
    score_b: m.score_b,
    rounds_played: m.rounds_played,
    forfeit_by: m.forfeit_by,
    elo_delta_a: m.elo_delta_a ?? undefined,
    elo_delta_b: m.elo_delta_b ?? undefined,
    history: m.history,
  };
}

function formatDate(raw: string): string {
  // SQLite CURRENT_TIMESTAMP is UTC "YYYY-MM-DD HH:MM:SS".
  const d = new Date(`${raw.replace(" ", "T")}Z`);
  return Number.isNaN(d.getTime())
    ? raw
    : d.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

function WorkshopCta() {
  return (
    <Link
      href="/"
      className="wax-button inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-bold tracking-wide text-[#F6EBD4] transition"
    >
      Open Bot Workshop &amp; Spar
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <path d="M3 8h9M8.5 4.5L12 8l-3.5 3.5" />
      </svg>
    </Link>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen px-4 py-8 text-[#2A1F16] sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="border-b border-[#BFA883] pb-5">
          <Link href="/" className="font-script text-3xl leading-none text-[#842020] hover:text-[#6E1A1A] sm:text-4xl">
            L&apos;Arène de Colonel Blotto
          </Link>
        </header>
        {children}
      </div>
    </div>
  );
}

function NoticeCard({ title, eyebrow, children }: { title: string; eyebrow: string; children: React.ReactNode }) {
  return (
    <section className="parchment-folio mx-auto max-w-xl rounded-[28px] px-8 py-10 text-center">
      <p className="font-script text-4xl leading-none text-[#842020]">{eyebrow}</p>
      <h1 className="mt-2 text-xl font-bold">{title}</h1>
      <div className="mt-3 text-sm leading-relaxed text-[#5A4634]">{children}</div>
      <div className="mt-6">
        <WorkshopCta />
      </div>
    </section>
  );
}

export function MatchReplayLoading() {
  return (
    <Frame>
      <p role="status" className="py-20 text-center text-sm italic text-[#6D5640]">
        Unsealing the dispatch…
      </p>
    </Frame>
  );
}

export default function MatchReplayView({ params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = use(params);
  const matchId = parseMatchId(rawId);
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const replay = useMemo(() => (state.status === "ready" ? toReplay(state.match) : null), [state]);
  const totalRounds = replay?.history.length ?? 0;
  const { currentRoundIndex, isPlaying, restart, togglePlay, scrub } = useReplayPlayer(totalRounds);

  useEffect(() => {
    if (matchId === null) return;
    let cancelled = false;
    api.getMatch(matchId).then(
      (match) => {
        if (cancelled) return;
        setState({ status: "ready", match });
        restart(match.history.length); // autoplay once the dispatch arrives
      },
      (err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) setState({ status: "missing" });
        else setState({ status: "error", message: err instanceof Error ? err.message : "Could not reach the arena server." });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [matchId, restart]);

  if (matchId === null || state.status === "missing") {
    return (
      <Frame>
        <NoticeCard eyebrow="Dépêche Introuvable" title="No Such Campaign Dispatch">
          The archives hold no ranked match{" "}
          <span className="font-mono text-[#842020]">#{rawId}</span>. The link may be mistyped, or the
          dispatch was never filed.
        </NoticeCard>
      </Frame>
    );
  }

  if (state.status === "error") {
    return (
      <Frame>
        <NoticeCard eyebrow="Courrier Interrompu" title="The Dispatch Could Not Be Delivered">
          {state.message}
        </NoticeCard>
      </Frame>
    );
  }

  if (state.status === "loading" || !replay) return <MatchReplayLoading />;

  const { match } = state;

  return (
    <Frame>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#6D5640]">
            Filed {formatDate(match.created_at)} · {match.rounds_played} rounds
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            Official Campaign Dispatch — Match #{match.match_id}
          </h1>
          <p className="mt-1.5 text-sm text-[#5A4634]">
            <span className="font-bold text-[#842020]">{replay.botAName}</span>
            <span className="mx-2 font-script text-xl text-[#6D5640]">contre</span>
            <span className="font-bold text-[#1D3557]">{replay.botBName}</span>
          </p>
        </div>
        <WorkshopCta />
      </div>

      {match.history_available ? (
        <CampusMap
          activeRound={replay.history[currentRoundIndex] ?? null}
          totalRounds={totalRounds}
          currentRoundIndex={currentRoundIndex}
          isPlaying={isPlaying}
          onTogglePlay={togglePlay}
          onScrub={scrub}
          botAName={replay.botAName}
          botBName={replay.botBName}
        />
      ) : (
        <p className="rounded-2xl border border-[#D6C7A5] bg-[#FBF7EB] px-5 py-3.5 text-sm italic text-[#5A4634]">
          This dispatch predates the replay archives: the final result survives, but the round-by-round
          map was not recorded.
        </p>
      )}

      <BattleDispatch
        replay={replay}
        currentRoundIndex={currentRoundIndex}
        onSelectRound={scrub}
        castleNames={CASTLE_NAMES}
      />

      <section className="parchment-folio flex flex-wrap items-center justify-between gap-4 rounded-[28px] px-6 py-5">
        <div>
          <p className="font-script text-2xl leading-none text-[#842020]">À Vous, Commandant</p>
          <p className="mt-1 text-sm text-[#3E2F22]">
            Think you can out-allocate the victor? Draft a Python strategy and blind-spar it against either
            regiment, with no login required.
          </p>
        </div>
        <WorkshopCta />
      </section>
    </Frame>
  );
}
