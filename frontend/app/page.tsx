"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import BotEditor from "@/components/BotEditor";
import BattleDispatch from "@/components/BattleDispatch";
import CampusMap from "@/components/CampusMap";
import FieldManual from "@/components/FieldManual";
import GauntletTracker, { recordGauntletVictory } from "@/components/GauntletTracker";
import { ActiveReplay, api, BotEntry, DormEntry, HouseBot, MatchOutcome, SparOpponent } from "@/lib/api";
import { BOT_PRESETS, BotPreset, STARTER_CODE } from "@/lib/botTemplates";

const CASTLE_NAMES = ["The Oval", "Lake Lagunita", "Green Library", "Hoover Tower", "Main Quad"];

const DEFAULT_OPPONENT: SparOpponent = { type: "house", id: "UniformBot" };

type ArenaData = {
  houseBots: HouseBot[];
  dorms: string[];
  leaderboard: BotEntry[];
  dormBoard: DormEntry[];
};

/** Fetches house bots, dorms, and both leaderboards in parallel. Pure — sets no state. */
async function fetchArenaData(): Promise<ArenaData> {
  const [hb, d, lb, db] = await Promise.all([
    api.getHouseBots(),
    api.getDorms(),
    api.getLeaderboard(),
    api.getDormLeaderboard(),
  ]);
  return { houseBots: hb.bots, dorms: d.dorms, leaderboard: lb.bots, dormBoard: db.dorms };
}

function CalligraphicDivider({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center gap-4 py-1 text-[#8A704E]" aria-hidden="true">
      <span className="h-px flex-1 bg-gradient-to-r from-transparent via-[#BFA883] to-[#9E8462]" />
      <span className="font-script text-2xl text-[#842020]">{label}</span>
      <span className="h-px flex-1 bg-gradient-to-l from-transparent via-[#BFA883] to-[#9E8462]" />
    </div>
  );
}

export default function BlottoArenaPage() {
  const [code, setCode] = useState(STARTER_CODE);
  // Last template loaded into the editor; edits beyond it count as an unsaved draft.
  const [baselineCode, setBaselineCode] = useState(STARTER_CODE);
  const [presetNotice, setPresetNotice] = useState<{
    name: string;
    code: string;
    previousDraft: string | null;
  } | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [houseBots, setHouseBots] = useState<HouseBot[]>([]);
  const [opponent, setOpponent] = useState<SparOpponent>(DEFAULT_OPPONENT);
  // Briefly highlights the sparring bar after a leaderboard "Spar" click.
  const [sparFlash, setSparFlash] = useState(false);
  const workshopRef = useRef<HTMLDivElement>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [dorms, setDorms] = useState<string[]>([]);
  const [leaderboard, setLeaderboard] = useState<BotEntry[]>([]);
  const [dormBoard, setDormBoard] = useState<DormEntry[]>([]);

  const [botName, setBotName] = useState("");
  const [author, setAuthor] = useState("");
  const [dorm, setDorm] = useState("");

  const [botAId, setBotAId] = useState<string>("");
  const [botBId, setBotBId] = useState<string>("");

  const [simResult, setSimResult] = useState<MatchOutcome | null>(null);
  const [rankedResult, setRankedResult] = useState<MatchOutcome | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [activeReplay, setActiveReplay] = useState<ActiveReplay | null>(null);
  const [currentRoundIndex, setCurrentRoundIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const totalRounds = activeReplay?.history.length ?? 0;

  const startReplay = useCallback((replay: ActiveReplay) => {
    setActiveReplay(replay);
    setCurrentRoundIndex(0);
    setIsPlaying(replay.history.length > 1);
  }, []);

  useEffect(() => {
    if (!isPlaying) return;
    const id = setInterval(() => {
      setCurrentRoundIndex((i) => {
        if (i >= totalRounds - 1) {
          setIsPlaying(false);
          return Math.max(0, totalRounds - 1);
        }
        return i + 1;
      });
    }, 35);
    return () => clearInterval(id);
  }, [isPlaying, totalRounds]);

  function handleTogglePlay() {
    if (totalRounds === 0) return;
    if (isPlaying) {
      setIsPlaying(false);
    } else {
      if (currentRoundIndex >= totalRounds - 1) setCurrentRoundIndex(0);
      setIsPlaying(true);
    }
  }

  function handleScrub(idx: number) {
    setIsPlaying(false);
    setCurrentRoundIndex(Math.max(0, Math.min(totalRounds - 1, idx)));
  }

  function handleCodeChange(next: string) {
    setCode(next);
    // Once the student edits the loaded preset, the "Loaded / Undo" notice is stale.
    if (presetNotice && next !== presetNotice.code) setPresetNotice(null);
  }

  function handleLoadPreset(preset: BotPreset) {
    if (code === preset.code) return;
    const hasDraft = code !== baselineCode;
    setPresetNotice({ name: preset.name, code: preset.code, previousDraft: hasDraft ? code : null });
    setBaselineCode(preset.code);
    setCode(preset.code);
  }

  function handleUndoPreset() {
    if (!presetNotice?.previousDraft) return;
    setCode(presetNotice.previousDraft);
    setPresetNotice(null);
  }

  const applyArenaData = useCallback((data: ArenaData) => {
    setHouseBots(data.houseBots);
    setDorms(data.dorms);
    // Keep the student's chosen dorm across refreshes; default to the first one.
    if (data.dorms.length) setDorm((current) => current || data.dorms[0]);
    setLeaderboard(data.leaderboard);
    // Keep a blind-spar target's displayed Elo current after ranked matches.
    setOpponent((cur) => {
      if (cur.type !== "bot") return cur;
      const fresh = data.leaderboard.find((b) => b.id === cur.id);
      return fresh && fresh.elo !== cur.elo ? { ...cur, elo: fresh.elo } : cur;
    });
    setDormBoard(data.dormBoard);
  }, []);

  const showLoadError = useCallback((err: unknown) => {
    setErrorMsg(err instanceof Error ? err.message : "Could not reach the arena server.");
  }, []);

  const refreshData = useCallback(
    () => fetchArenaData().then(applyArenaData, showLoadError),
    [applyArenaData, showLoadError],
  );

  // Initial load: state is only set in the promise callbacks, and skipped after unmount.
  useEffect(() => {
    let cancelled = false;
    fetchArenaData().then(
      (data) => {
        if (!cancelled) applyArenaData(data);
      },
      (err) => {
        if (!cancelled) showLoadError(err);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [applyArenaData, showLoadError]);

  async function handleSimulate() {
    setLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await api.simulate(code, opponent, 100);
      setSimResult(res);
      const blindSpar = opponent.type === "bot";
      const oppName = res.opponent_name ?? (blindSpar ? opponent.name : opponent.id);
      startReplay({ ...res, mode: "simulate", blindSpar, botAName: "Your Bot", botBName: oppName });
      if (opponent.type === "house" && res.winner === "A" && res.forfeit_by === null) {
        recordGauntletVictory(opponent.id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Simulation failed.");
    } finally {
      setLoading(false);
    }
  }

  function handleSelectOpponent(value: string) {
    const [kind, id] = value.split(":", 2) as ["house" | "bot", string];
    if (kind === "house") {
      setOpponent({ type: "house", id });
      return;
    }
    const bot = leaderboard.find((b) => b.id === Number(id));
    if (bot) setOpponent({ type: "bot", id: bot.id, name: bot.name, dorm: bot.dorm, elo: bot.elo });
  }

  function handleSparWith(bot: BotEntry) {
    setOpponent({ type: "bot", id: bot.id, name: bot.name, dorm: bot.dorm, elo: bot.elo });
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    workshopRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    setSparFlash(true);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setSparFlash(false), 2200);
  }

  useEffect(
    () => () => {
      if (flashTimer.current) clearTimeout(flashTimer.current);
    },
    [],
  );

  const opponentValue = `${opponent.type}:${opponent.id}`;

  async function handleSubmitBot(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const created = await api.submitBot(botName, author, dorm, code);
      setStatusMsg(`Enlisted "${created.name}" for ${created.dorm} at ${created.elo} Elo.`);
      setBotName("");
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Submission failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRankedMatch() {
    if (!botAId || !botBId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.runRankedMatch(Number(botAId), Number(botBId), 100);
      setRankedResult(res);
      const nameOf = (id: string) => leaderboard.find((b) => b.id === Number(id))?.name ?? `Bot #${id}`;
      startReplay({ ...res, mode: "ranked", botAName: nameOf(botAId), botBName: nameOf(botBId) });
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Ranked match failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen px-4 py-8 text-[#2A1F16] sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl space-y-10">
        {/* French Broadsheet Masthead */}
        <header className="relative border-b border-[#BFA883] pb-7">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <p className="font-script text-4xl leading-none text-[#842020] sm:text-5xl">
                L&apos;Arène de Colonel Blotto
              </p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#2A1F16] sm:text-4xl">
                Colonel Blotto Arena
              </h1>
              <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[#5A4634]">
                Dispatch one hundred troops across five campus citadels over one hundred rounds.
                Compose your Python doctrine below, test it against house commanders, and enlist
                your regiment for your Stanford dorm.
              </p>
            </div>

            <div className="flex items-center gap-4">
              <div className="hidden sm:block text-right text-xs italic text-[#6D5640]">
                <div>{leaderboard.length} Enlisted Bots</div>
                <div>{dormBoard.length} Active Dorms</div>
              </div>
              <button
                onClick={refreshData}
                className="rounded-full border border-[#B09670] bg-[#F3E9D4] px-5 py-2 text-xs font-bold tracking-wide text-[#4A3828] shadow-xs transition hover:bg-[#E6D7BA]"
              >
                Refresh Ledgers
              </button>
            </div>
          </div>
        </header>

        {/* Notices */}
        {errorMsg && (
          <div className="rounded-2xl border border-[#B97A76] bg-[#F2DFDA] px-5 py-3.5 text-sm text-[#761C1C]">
            {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div className="rounded-2xl border border-[#8FA88B] bg-[#E3EDE0] px-5 py-3.5 text-sm text-[#264726]">
            {statusMsg}
          </div>
        )}

        {/* Centerpiece: Detailed Cartographic Campus Map */}
        <CampusMap
          activeRound={activeReplay?.history[currentRoundIndex] ?? null}
          totalRounds={totalRounds}
          currentRoundIndex={currentRoundIndex}
          isPlaying={isPlaying}
          onTogglePlay={handleTogglePlay}
          onScrub={handleScrub}
          botAName={activeReplay?.botAName}
          botBName={activeReplay?.botBName}
        />

        {activeReplay && (
          <BattleDispatch
            replay={activeReplay}
            currentRoundIndex={currentRoundIndex}
            onSelectRound={handleScrub}
            castleNames={CASTLE_NAMES}
          />
        )}

        <CalligraphicDivider label="Ordre de Bataille" />

        {/* Strategy Desk + Enlistment Folio */}
        <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div
            ref={workshopRef}
            className={`${manualOpen ? "lg:col-span-12" : "lg:col-span-8"} scroll-mt-6 space-y-4`}
          >
            <div className="flex flex-wrap items-end justify-between gap-2 px-1">
              <div>
                <span className="font-script text-3xl leading-none text-[#842020]">
                  Doctrine
                </span>
                <h2 className="text-lg font-bold text-[#2A1F16]">Draft Your Strategy</h2>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="hidden text-xs italic text-[#6D5640] sm:inline">
                  Must define play_round(state, memory)
                </span>
                <button
                  type="button"
                  onClick={() => setManualOpen((o) => !o)}
                  aria-expanded={manualOpen}
                  aria-controls="field-manual"
                  className={`flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-bold tracking-wide shadow-xs transition ${
                    manualOpen
                      ? "border-[#842020] bg-[#842020] text-[#F6EBD4] hover:bg-[#6E1A1A]"
                      : "border-[#B09670] bg-[#F3E9D4] text-[#4A3828] hover:bg-[#E6D7BA]"
                  }`}
                >
                  <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                    <path d="M8 3.5C6.5 2.4 4.3 2 1.75 2.25v10C4.3 12 6.5 12.4 8 13.5c1.5-1.1 3.7-1.5 6.25-1.25v-10C11.7 2 9.5 2.4 8 3.5z" strokeLinejoin="round" />
                    <path d="M8 3.5v10" />
                  </svg>
                  {manualOpen ? "Close Field Manual" : "Field Manual"}
                </button>
              </div>
            </div>

            {/* Example Bot Presets */}
            <div className="space-y-2 px-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs italic text-[#5A4634]">Load an example:</span>
                {BOT_PRESETS.map((p) => {
                  const active = code === p.code;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      title={p.tagline}
                      onClick={() => handleLoadPreset(p)}
                      aria-pressed={active}
                      className={`rounded-full border px-3 py-1 text-xs transition ${
                        active
                          ? "border-[#842020] bg-[#F2DFDA] font-bold text-[#842020]"
                          : "border-[#BFA883] bg-[#FBF7EB] text-[#4A3828] hover:border-[#842020] hover:text-[#842020]"
                      }`}
                    >
                      {p.name}
                    </button>
                  );
                })}
              </div>
              {presetNotice && (
                <div
                  role="status"
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-[#D6C7A5] bg-[#FBF7EB]/80 px-3 py-1.5 text-xs text-[#3E2F22]"
                >
                  <span>
                    Loaded <strong className="text-[#842020]">{presetNotice.name}</strong>.
                    Press <em>Test 100 Rounds</em> to see it march.
                  </span>
                  {presetNotice.previousDraft !== null && (
                    <button
                      type="button"
                      onClick={handleUndoPreset}
                      className="font-bold text-[#1D3557] underline decoration-dotted underline-offset-2 hover:text-[#842020]"
                    >
                      Undo: restore my draft
                    </button>
                  )}
                </div>
              )}
            </div>

            <div
              className={
                manualOpen
                  ? "grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)]"
                  : undefined
              }
            >
              <BotEditor value={code} onChange={handleCodeChange} />
              {manualOpen && (
                // On desktop the manual is pinned to the editor's height and scrolls internally.
                <div id="field-manual" className="relative">
                  <div className="lg:absolute lg:inset-0">
                    <FieldManual onClose={() => setManualOpen(false)} />
                  </div>
                </div>
              )}
            </div>

            {/* Sparring Bar */}
            <div
              className={`parchment-folio flex flex-wrap items-center justify-between gap-4 rounded-[24px] px-5 py-4 transition-shadow duration-500 ${
                sparFlash ? "shadow-[0_0_0_3px_#1D3557,0_0_18px_rgba(29,53,87,0.35)]" : ""
              }`}
            >
              <div className="flex flex-wrap items-center gap-3">
                <label htmlFor="spar-opponent" className="text-xs italic text-[#5A4634]">
                  Spar against:
                </label>
                <select
                  id="spar-opponent"
                  value={opponentValue}
                  onChange={(e) => handleSelectOpponent(e.target.value)}
                  className="max-w-full rounded-full border border-[#B89F79] bg-[#FAF3E4] px-4 py-1.5 text-sm text-[#2A1F16] focus:border-[#842020] focus:outline-none"
                >
                  <optgroup label="House Commanders (Campaign Gauntlet)">
                    {houseBots.map((hb) => (
                      <option key={hb.name} value={`house:${hb.name}`}>
                        {hb.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Enlisted Leaderboard Bots (Blind Sparring)">
                    {leaderboard.length === 0 && (
                      <option disabled value="">
                        No bots enlisted yet
                      </option>
                    )}
                    {leaderboard.map((b) => (
                      <option key={b.id} value={`bot:${b.id}`}>
                        {b.name} — {b.dorm} · {b.elo} Elo
                      </option>
                    ))}
                    {/* Keep a targeted bot selectable if it drops off the fetched leaderboard. */}
                    {opponent.type === "bot" && !leaderboard.some((b) => b.id === opponent.id) && (
                      <option value={opponentValue}>
                        {opponent.name} — {opponent.dorm} · {opponent.elo} Elo
                      </option>
                    )}
                  </optgroup>
                </select>
                <button
                  onClick={handleSimulate}
                  disabled={loading}
                  className="wax-button rounded-full px-5 py-2 text-xs font-bold tracking-wide text-[#F6EBD4] transition disabled:opacity-50"
                >
                  {loading ? "Marching..." : "Test 100 Rounds"}
                </button>
              </div>

              {simResult && (
                <div className="text-sm text-[#3E2F22]">
                  <strong className="text-[#842020]">
                    {simResult.winner === "A"
                      ? "Victory"
                      : simResult.winner === "B"
                      ? "Defeat"
                      : "Stalemate"}
                  </strong>{" "}
                  ({simResult.score_a} – {simResult.score_b})
                  {simResult.forfeit_by && ` · Forfeit by ${simResult.forfeit_by}`}
                </div>
              )}

              {opponent.type === "bot" && (
                <div
                  role="status"
                  className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#D6C7A5] pt-3 text-xs text-[#3E2F22]"
                >
                  <span className="rounded-full border border-[#1D3557] bg-[#E4E8EE] px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#1D3557]">
                    Unranked Blind Spar • Elo Unaffected
                  </span>
                  <span>
                    Target: <strong className="text-[#1D3557]">{opponent.name}</strong>{" "}
                    <span className="italic text-[#6D5640]">
                      ({opponent.dorm}, {opponent.elo} Elo) — its code stays sealed.
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpponent(DEFAULT_OPPONENT)}
                    className="font-bold text-[#842020] underline decoration-dotted underline-offset-2 hover:text-[#6E1A1A]"
                  >
                    Reset to House Bot
                  </button>
                </div>
              )}
            </div>

            <GauntletTracker
              houseBots={houseBots}
              activeTarget={opponent.type === "house" ? opponent.id : null}
              onSelectTarget={(name) => setOpponent({ type: "house", id: name })}
            />
          </div>

          {/* Enlistment Folio */}
          <form
            onSubmit={handleSubmitBot}
            className={`parchment-folio ${
              manualOpen ? "lg:col-span-12" : "lg:col-span-4"
            } flex flex-col justify-between rounded-[28px] p-6`}
          >
            <div className="space-y-4">
              <div className="border-b border-[#D5C2A1] pb-3">
                <p className="font-script text-3xl leading-none text-[#842020]">Enrôlement</p>
                <h2 className="mt-1 text-lg font-bold text-[#2A1F16]">Enlist a Ranked Bot</h2>
              </div>

              <div
                className={
                  manualOpen ? "space-y-4 lg:grid lg:grid-cols-3 lg:gap-4 lg:space-y-0" : "space-y-4"
                }
              >

              <div>
                <label htmlFor="bot-name" className="mb-1 block text-xs italic text-[#5A4634]">
                  Regiment / Bot Name
                </label>
                <input
                  id="bot-name"
                  required
                  minLength={2}
                  maxLength={40}
                  value={botName}
                  onChange={(e) => setBotName(e.target.value)}
                  placeholder="CardinalCrusher"
                  className="w-full rounded-2xl border border-[#BFA883] bg-[#FAF3E4] px-4 py-2 text-sm text-[#2A1F16] placeholder:text-[#9A856B] focus:border-[#842020] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="bot-author" className="mb-1 block text-xs italic text-[#5A4634]">
                  Commander / SUNet
                </label>
                <input
                  id="bot-author"
                  required
                  minLength={2}
                  maxLength={40}
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Your Name"
                  className="w-full rounded-2xl border border-[#BFA883] bg-[#FAF3E4] px-4 py-2 text-sm text-[#2A1F16] placeholder:text-[#9A856B] focus:border-[#842020] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="bot-dorm" className="mb-1 block text-xs italic text-[#5A4634]">
                  Dorm / Residence
                </label>
                <select
                  id="bot-dorm"
                  value={dorm}
                  onChange={(e) => setDorm(e.target.value)}
                  className="w-full rounded-2xl border border-[#BFA883] bg-[#FAF3E4] px-4 py-2 text-sm text-[#2A1F16] focus:border-[#842020] focus:outline-none"
                >
                  {dorms.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="prussian-button mt-6 w-full rounded-full py-2.5 text-xs font-bold tracking-wide text-[#F6EBD4] transition disabled:opacity-50"
            >
              Seal &amp; Submit to Arena
            </button>
          </form>
        </section>

        {/* Ranked Engagement Strip */}
        <section className="parchment-folio rounded-[28px] px-6 py-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="pr-2">
                <span className="font-script block text-2xl leading-none text-[#842020]">
                  Duel Officiel
                </span>
                <h2 className="text-base font-bold text-[#2A1F16]">Ranked Engagement</h2>
              </div>

              <select
                aria-label="Select Bot A"
                value={botAId}
                onChange={(e) => setBotAId(e.target.value)}
                className="rounded-full border border-[#B89F79] bg-[#FAF3E4] px-4 py-1.5 text-sm text-[#2A1F16]"
              >
                <option value="">Select Bot A</option>
                {leaderboard.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.dorm})
                  </option>
                ))}
              </select>

              <span className="font-script text-2xl text-[#6D5640]">contre</span>

              <select
                aria-label="Select Bot B"
                value={botBId}
                onChange={(e) => setBotBId(e.target.value)}
                className="rounded-full border border-[#B89F79] bg-[#FAF3E4] px-4 py-1.5 text-sm text-[#2A1F16]"
              >
                <option value="">Select Bot B</option>
                {leaderboard.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.dorm})
                  </option>
                ))}
              </select>

              <button
                onClick={handleRankedMatch}
                disabled={loading || !botAId || !botBId}
                className="wax-button rounded-full px-5 py-2 text-xs font-bold tracking-wide text-[#F6EBD4] transition disabled:opacity-40"
              >
                Commence Match
              </button>
            </div>

            {rankedResult && (
              <div className="text-sm text-[#3E2F22]">
                Victor: <strong className="text-[#842020]">{rankedResult.winner}</strong> (
                {rankedResult.score_a} – {rankedResult.score_b}) · Elo: {rankedResult.elo_a} /{" "}
                {rankedResult.elo_b}
              </div>
            )}
          </div>
        </section>

        <CalligraphicDivider label="Registres d'Honneur" />

        {/* Standings Ledgers */}
        <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="parchment-folio lg:col-span-7 rounded-[28px] p-6">
            <div className="mb-4 flex items-end justify-between border-b border-[#D5C2A1] pb-3">
              <div>
                <span className="font-script block text-3xl leading-none text-[#842020]">
                  Commandants
                </span>
                <h2 className="mt-0.5 text-lg font-bold text-[#2A1F16]">Bot Standings</h2>
              </div>
              <span className="text-xs italic text-[#6D5640]">Ranked by Elo</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#D5C2A1] text-xs italic text-[#6D5640]">
                  <tr>
                    <th className="pb-2.5 font-normal">#</th>
                    <th className="pb-2.5 font-normal">Bot</th>
                    <th className="pb-2.5 font-normal">Dorm</th>
                    <th className="pb-2.5 text-right font-normal">Elo</th>
                    <th className="pb-2.5 text-right font-normal">W–L–T</th>
                    <th className="pb-2.5 text-right font-normal">
                      <span className="sr-only">Spar</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DFD0B4]">
                  {leaderboard.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center italic text-[#6D5640]">
                        No bots enlisted yet.
                      </td>
                    </tr>
                  ) : (
                    leaderboard.map((b, i) => (
                      <tr key={b.id} className="transition hover:bg-[#EAE0C9]/55">
                        <td className="py-3 text-xs text-[#6D5640]">{i + 1}</td>
                        <td className="py-3">
                          <div className="font-bold text-[#2A1F16]">{b.name}</div>
                          <div className="text-xs italic text-[#6D5640]">{b.author}</div>
                        </td>
                        <td className="py-3 text-[#4A3828]">{b.dorm}</td>
                        <td className="py-3 text-right font-bold text-[#842020]">{b.elo}</td>
                        <td className="py-3 text-right text-xs text-[#5A4634]">
                          {b.wins}–{b.losses}–{b.ties}
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleSparWith(b)}
                            aria-label={`Spar against ${b.name} (unranked)`}
                            className={`rounded-full border px-3 py-0.5 text-[11px] font-bold tracking-wide transition ${
                              opponent.type === "bot" && opponent.id === b.id
                                ? "border-[#1D3557] bg-[#1D3557] text-[#F6EBD4]"
                                : "border-[#1D3557]/60 bg-[#FBF7EB] text-[#1D3557] hover:bg-[#1D3557] hover:text-[#F6EBD4]"
                            }`}
                          >
                            Spar
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="parchment-folio lg:col-span-5 rounded-[28px] p-6">
            <div className="mb-4 flex items-end justify-between border-b border-[#D5C2A1] pb-3">
              <div>
                <span className="font-script block text-3xl leading-none text-[#293F52]">
                  Résidences
                </span>
                <h2 className="mt-0.5 text-lg font-bold text-[#2A1F16]">Dorm Standings</h2>
              </div>
              <span className="text-xs italic text-[#6D5640]">Average Elo</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#D5C2A1] text-xs italic text-[#6D5640]">
                  <tr>
                    <th className="pb-2.5 font-normal">#</th>
                    <th className="pb-2.5 font-normal">Dorm</th>
                    <th className="pb-2.5 text-right font-normal">Bots</th>
                    <th className="pb-2.5 text-right font-normal">Avg Elo</th>
                    <th className="pb-2.5 text-right font-normal">Wins</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DFD0B4]">
                  {dormBoard.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center italic text-[#6D5640]">
                        Enlist a bot to place your dorm on the ledger.
                      </td>
                    </tr>
                  ) : (
                    dormBoard.map((d, i) => (
                      <tr key={d.dorm} className="transition hover:bg-[#EAE0C9]/55">
                        <td className="py-3 text-xs text-[#6D5640]">{i + 1}</td>
                        <td className="py-3 font-bold text-[#2A1F16]">{d.dorm}</td>
                        <td className="py-3 text-right text-[#5A4634]">{d.bot_count}</td>
                        <td className="py-3 text-right font-bold text-[#293F52]">{d.avg_elo}</td>
                        <td className="py-3 text-right text-xs text-[#5A4634]">{d.total_wins}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
