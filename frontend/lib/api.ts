const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export interface BotEntry {
  id: number;
  name: string;
  author: string;
  dorm: string;
  elo: number;
  wins: number;
  losses: number;
  ties: number;
}

export interface DormEntry {
  dorm: string;
  bot_count: number;
  avg_elo: number;
  top_elo: number;
  total_wins: number;
  total_losses: number;
  total_ties: number;
}

export interface MatchOutcome {
  winner: "A" | "B" | "TIE";
  score_a: number;
  score_b: number;
  rounds_played: number;
  forfeit_by: string | null;
  forfeit_reason?: string | null;
  elo_a?: number;
  elo_b?: number;
  elo_delta_a?: number;
  elo_delta_b?: number;
  history: RoundRecord[];
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.detail || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getHouseBots: () => request<{ bots: { name: string; description: string }[] }>("/api/house-bots"),
  getDorms: () => request<{ dorms: string[] }>("/api/dorms"),
  getLeaderboard: () => request<{ bots: BotEntry[] }>("/api/leaderboard"),
  getDormLeaderboard: () => request<{ dorms: DormEntry[] }>("/api/leaderboard/dorms"),
  simulate: (code_a: string, opponent_house_bot: string, rounds = 100) =>
    request<MatchOutcome>("/api/simulate", {
      method: "POST",
      body: JSON.stringify({ code_a, opponent_house_bot, rounds }),
    }),
  submitBot: (name: string, author: string, dorm: string, code: string) =>
    request<BotEntry>("/api/bots", {
      method: "POST",
      body: JSON.stringify({ name, author, dorm, code }),
    }),
  runRankedMatch: (bot_a_id: number, bot_b_id: number, rounds = 100) =>
    request<MatchOutcome>("/api/matches", {
      method: "POST",
      body: JSON.stringify({ bot_a_id, bot_b_id, rounds }),
    }),
};

export interface RoundRecord {
  round: number;
  alloc_a: number[];
  alloc_b: number[];
  score_a: number;
  score_b: number;
}

export interface ActiveReplay {
  mode: "simulate" | "ranked";
  botAName: string;
  botBName: string;
  winner: "A" | "B" | "TIE";
  score_a: number;
  score_b: number;
  rounds_played: number;
  forfeit_by?: string | null;
  forfeit_reason?: string | null;
  elo_a?: number;
  elo_b?: number;
  elo_delta_a?: number;
  elo_delta_b?: number;
  history: RoundRecord[];
}
