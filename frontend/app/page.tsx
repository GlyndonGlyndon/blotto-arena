"use client";

import { useEffect, useState } from "react";
import { api, BotEntry, DormEntry, MatchOutcome } from "@/lib/api";

const STARTER_CODE = `def play_round(state, memory):
    # Allocate 100 troops across 5 castles (values: 10, 20, 30, 40, 50)
    return [0, 0, 33, 33, 34]
`;

export default function BlottoArenaPage() {
  const [code, setCode] = useState(STARTER_CODE);
  const [houseBots, setHouseBots] = useState<{ name: string; description: string }[]>([]);
  const [selectedHouseBot, setSelectedHouseBot] = useState("UniformBot");
  const [dorms, setDorms] = useState<string[]>([]);
  const [leaderboard, setLeaderboard] = useState<BotEntry[]>([]);
  const [dormBoard, setDormBoard] = useState<DormEntry[]>([]);

  // Submit form state
  const [botName, setBotName] = useState("");
  const [author, setAuthor] = useState("");
  const [dorm, setDorm] = useState("");

  // Ranked match state
  const [botAId, setBotAId] = useState<string>("");
  const [botBId, setBotBId] = useState<string>("");

  // Feedback state
  const [simResult, setSimResult] = useState<MatchOutcome | null>(null);
  const [rankedResult, setRankedResult] = useState<MatchOutcome | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function refreshData() {
    try {
      const [hb, d, lb, db] = await Promise.all([
        api.getHouseBots(),
        api.getDorms(),
        api.getLeaderboard(),
        api.getDormLeaderboard(),
      ]);
      setHouseBots(hb.bots);
      setDorms(d.dorms);
      if (d.dorms.length && !dorm) setDorm(d.dorms[0]);
      setLeaderboard(lb.bots);
      setDormBoard(db.dorms);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to connect to backend API.");
    }
  }

  useEffect(() => {
    refreshData();
  }, []);

  async function handleSimulate() {
    setLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await api.simulate(code, selectedHouseBot, 100);
      setSimResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Simulation failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmitBot(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const created = await api.submitBot(botName, author, dorm, code);
      setStatusMsg(`Submitted "${created.name}" for ${created.dorm} (Starting Elo: ${created.elo})`);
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
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Ranked match failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-6 md:p-10">
      <div className="max-w-6xl mx-auto space-y-8">
        <header className="border-b border-zinc-800 pb-4 flex flex-col md:flex-row md:items-end justify-between gap-2">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-red-500">
              Stanford Colonel Blotto Arena
            </h1>
            <p className="text-sm text-zinc-400">
              100 troops · 5 castles (10–50 pts) · 100-round matches · Dorm Elo standings
            </p>
          </div>
          <button
            onClick={refreshData}
            className="text-xs px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700"
          >
            Refresh Leaderboards
          </button>
        </header>

        {errorMsg && (
          <div className="p-3 rounded bg-red-950/60 border border-red-700 text-red-200 text-sm">
            {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div className="p-3 rounded bg-emerald-950/60 border border-emerald-700 text-emerald-200 text-sm">
            {statusMsg}
          </div>
        )}

        {/* Top Grid: Code Editor + Submit / Simulate */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-zinc-200">Bot Python Code</h2>
              <span className="text-xs text-zinc-400">Must define play_round(state, memory)</span>
            </div>
            <textarea
              value={code}
              onChange={(e) => setCode(e.target.value)}
              spellCheck={false}
              rows={14}
              className="w-full font-mono text-sm bg-zinc-950 text-emerald-300 border border-zinc-800 rounded-lg p-3 focus:outline-none focus:border-red-500"
            />
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={selectedHouseBot}
                onChange={(e) => setSelectedHouseBot(e.target.value)}
                className="bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm"
              >
                {houseBots.map((hb) => (
                  <option key={hb.name} value={hb.name}>
                    vs {hb.name}
                  </option>
                ))}
              </select>
              <button
                onClick={handleSimulate}
                disabled={loading}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-sm font-medium"
              >
                {loading ? "Running..." : "Test vs House Bot"}
              </button>
              {simResult && (
                <span className="text-sm text-zinc-300">
                  Winner: <strong className="text-white">{simResult.winner}</strong> ({simResult.score_a} –{" "}
                  {simResult.score_b})
                  {simResult.forfeit_by && ` · Forfeit by ${simResult.forfeit_by}`}
                </span>
              )}
            </div>
          </div>

          {/* Submit Bot Form */}
          <form
            onSubmit={handleSubmitBot}
            className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4 flex flex-col justify-between"
          >
            <div className="space-y-3">
              <h2 className="font-semibold text-zinc-200">Submit Ranked Bot</h2>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Bot Name</label>
                <input
                  required
                  minLength={2}
                  maxLength={40}
                  value={botName}
                  onChange={(e) => setBotName(e.target.value)}
                  placeholder="CardinalCrusher"
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Author</label>
                <input
                  required
                  minLength={2}
                  maxLength={40}
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Your Name / SUNet"
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Stanford Dorm</label>
                <select
                  value={dorm}
                  onChange={(e) => setDorm(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm"
                >
                  {dorms.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-sm font-medium"
            >
              Submit to Arena
            </button>
          </form>
        </section>

        {/* Ranked Match Runner */}
        <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-wrap items-center gap-3">
          <h2 className="font-semibold text-zinc-200 mr-2">Run Ranked Match:</h2>
          <select
            value={botAId}
            onChange={(e) => setBotAId(e.target.value)}
            className="bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm"
          >
            <option value="">Select Bot A</option>
            {leaderboard.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.dorm})
              </option>
            ))}
          </select>
          <span className="text-zinc-400 text-sm">vs</span>
          <select
            value={botBId}
            onChange={(e) => setBotBId(e.target.value)}
            className="bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm"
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
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-sm font-medium"
          >
            Fight!
          </button>
          {rankedResult && (
            <span className="text-sm text-zinc-300">
              Winner: <strong className="text-white">{rankedResult.winner}</strong> ({rankedResult.score_a} –{" "}
              {rankedResult.score_b}) · New Elos: {rankedResult.elo_a} / {rankedResult.elo_b}
            </span>
          )}
        </section>

        {/* Leaderboards Grid */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Individual Bot Leaderboard */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
            <h2 className="font-semibold text-zinc-200 mb-3">Top Bots</h2>
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="py-2">#</th>
                  <th>Bot</th>
                  <th>Dorm</th>
                  <th className="text-right">Elo</th>
                  <th className="text-right">W-L-T</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {leaderboard.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-zinc-500">
                      No bots submitted yet.
                    </td>
                  </tr>
                ) : (
                  leaderboard.map((b, i) => (
                    <tr key={b.id}>
                      <td className="py-2 text-zinc-400">{i + 1}</td>
                      <td className="font-medium">{b.name}</td>
                      <td className="text-zinc-400">{b.dorm}</td>
                      <td className="text-right font-mono text-emerald-400">{b.elo}</td>
                      <td className="text-right text-zinc-400">
                        {b.wins}-{b.losses}-{b.ties}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Stanford Dorm Leaderboard */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
            <h2 className="font-semibold text-zinc-200 mb-3">Stanford Dorm Standings</h2>
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="py-2">#</th>
                  <th>Dorm</th>
                  <th className="text-right">Bots</th>
                  <th className="text-right">Avg Elo</th>
                  <th className="text-right">Wins</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {dormBoard.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-zinc-500">
                      Submit a bot to put your dorm on the board.
                    </td>
                  </tr>
                ) : (
                  dormBoard.map((d, i) => (
                    <tr key={d.dorm}>
                      <td className="py-2 text-zinc-400">{i + 1}</td>
                      <td className="font-medium">{d.dorm}</td>
                      <td className="text-right text-zinc-400">{d.bot_count}</td>
                      <td className="text-right font-mono text-red-400">{d.avg_elo}</td>
                      <td className="text-right text-zinc-400">{d.total_wins}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
