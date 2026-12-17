import type { Metadata } from "next";
import { Suspense } from "react";
import MatchReplayView, { MatchReplayLoading } from "@/components/MatchReplayView";
import type { MatchRecord } from "@/lib/api";
import { SOCIAL_CARD_IMAGE } from "@/lib/socialCard";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
const FALLBACK_TITLE = "Campaign Dispatch — Blotto Arena";
const FALLBACK_DESCRIPTION =
  "Watch this ranked Colonel Blotto campaign unfold round by round on the Blotto Arena map, then draft a bot to challenge the victor.";

type MatchSummary = Pick<MatchRecord, "match_id" | "bot_a_name" | "bot_b_name" | "score_a" | "score_b" | "rounds_played">;

/** Summary for link previews. Never throws: a slow, offline or missing backend yields null. */
async function fetchMatchSummary(id: string): Promise<MatchSummary | null> {
  if (!/^\d+$/.test(id)) return null;
  try {
    const res = await fetch(`${API_BASE}/api/matches/${id}`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    return (await res.json()) as MatchSummary;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: PageProps<"/match/[id]">): Promise<Metadata> {
  const { id } = await params;
  const match = await fetchMatchSummary(id);

  const title = match
    ? `Match #${match.match_id}: ${match.bot_a_name ?? "Unknown Commander"} vs. ${
        match.bot_b_name ?? "Unknown Commander"
      } — Blotto Arena`
    : FALLBACK_TITLE;
  const description = match
    ? `Final Score ${match.score_a}–${match.score_b}. Watch the interactive ${match.rounds_played}-round battle replay on the Blotto Arena map.`
    : FALLBACK_DESCRIPTION;

  return {
    title,
    description,
    // Setting openGraph/twitter here replaces the root layout's, so the card is listed explicitly.
    openGraph: {
      type: "article",
      url: `/match/${id}`,
      siteName: "Blotto Arena",
      title,
      description,
      images: [SOCIAL_CARD_IMAGE],
    },
    twitter: { card: "summary_large_image", title, description, images: [SOCIAL_CARD_IMAGE] },
  };
}

export default function MatchPage({ params }: PageProps<"/match/[id]">) {
  return (
    <Suspense fallback={<MatchReplayLoading />}>
      <MatchReplayView params={params} />
    </Suspense>
  );
}
