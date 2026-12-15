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

export interface DormOptions {
  dorms: string[];
  stanford_dorms: string[];
  open_affiliations: string[];
}

/** POST /api/bots response. `commander_key` is returned only this once. */
export interface EnlistedBot {
  id: number;
  name: string;
  author: string;
  dorm: string;
  elo: number;
  commander_key: string;
}

/** PUT /api/bots/{id} response (never includes code or the key hash). */
export interface UpdatedBot extends BotEntry {
  elo_reset: boolean;
}

/** GET /api/matches/{id}: a stored ranked match for shareable replay links. */
export interface MatchRecord {
  match_id: number;
  bot_a_id: number;
  bot_a_name: string | null;
  bot_b_id: number;
  bot_b_name: string | null;
  winner: "A" | "B" | "TIE";
  score_a: number;
  score_b: number;
  rounds_played: number;
  forfeit_by: string | null;
  elo_delta_a: number | null;
  elo_delta_b: number | null;
  created_at: string;
  /** False for matches recorded before replays were archived; `history` is then empty. */
  history_available: boolean;
  history: RoundRecord[];
}

export interface MatchOutcome {
  /** Set on ranked matches (POST /api/matches); used for shareable /match/{id} links. */
  match_id?: number;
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

/** An API error carrying the HTTP status, so callers can tell 404/403/429 apart. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = typeof data.detail === "string" ? data.detail : null;
    throw new ApiError(detail || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export const api = {
  getHouseBots: () => request<{ bots: HouseBot[] }>("/api/house-bots"),
  getDorms: () => request<DormOptions>("/api/dorms"),
  getLeaderboard: () => request<{ bots: BotEntry[] }>("/api/leaderboard"),
  getDormLeaderboard: () => request<{ dorms: DormEntry[] }>("/api/leaderboard/dorms"),
  simulate: (code_a: string, opponent: SparOpponent, rounds = 100) =>
    request<MatchOutcome>("/api/simulate", {
      method: "POST",
      body: JSON.stringify({ code_a, opponent_type: opponent.type, opponent_id: opponent.id, rounds }),
    }),
  submitBot: (name: string, author: string, dorm: string, code: string) =>
    request<EnlistedBot>("/api/bots", {
      method: "POST",
      body: JSON.stringify({ name, author, dorm, code }),
    }),
  updateBot: (botId: number, code: string, commander_key: string, reset_elo = false) =>
    request<UpdatedBot>(`/api/bots/${botId}`, {
      method: "PUT",
      body: JSON.stringify({ code, commander_key, reset_elo }),
    }),
  getMatch: (matchId: number) => request<MatchRecord>(`/api/matches/${matchId}`),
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
  /** Ranked match ID; enables the "Copy Dispatch Link" share button. */
  matchId?: number;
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
