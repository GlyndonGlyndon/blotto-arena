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

export interface HouseBot {
  name: string;
  description: string;
}

/** Who the Workshop spars against: a built-in house commander or an enlisted bot (blind spar). */
export type SparOpponent =
  | { type: "house"; id: string }
  | { type: "bot"; id: number; name: string; dorm: string; elo: number };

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
  /** Present on /api/simulate responses, which are always unranked. */
  ranked?: boolean;
  opponent_type?: "house" | "bot";
  opponent_name?: string;
  /** Public profile of the enlisted opponent in a blind spar (never its code). */
  opponent?: { id: number; name: string; dorm: string; elo: number };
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
  getHouseBots: () => request<{ bots: HouseBot[] }>("/api/house-bots"),
  getDorms: () => request<{ dorms: string[] }>("/api/dorms"),
  getLeaderboard: () => request<{ bots: BotEntry[] }>("/api/leaderboard"),
  getDormLeaderboard: () => request<{ dorms: DormEntry[] }>("/api/leaderboard/dorms"),
  simulate: (code_a: string, opponent: SparOpponent, rounds = 100) =>
    request<MatchOutcome>("/api/simulate", {
      method: "POST",
      body: JSON.stringify({ code_a, opponent_type: opponent.type, opponent_id: opponent.id, rounds }),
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
  /** True when a simulation was a blind spar against an enlisted leaderboard bot. */
  blindSpar?: boolean;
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
