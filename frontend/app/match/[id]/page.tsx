import type { Metadata } from "next";
import { Suspense } from "react";
import MatchReplayView, { MatchReplayLoading } from "@/components/MatchReplayView";

export async function generateMetadata({ params }: PageProps<"/match/[id]">): Promise<Metadata> {
  const { id } = await params;
  const title = /^\d+$/.test(id)
    ? `Match #${id} · L'Arène de Colonel Blotto`
    : "Dispatch Not Found · L'Arène de Colonel Blotto";
  const description = "Watch this ranked Colonel Blotto campaign unfold round by round, then draft a bot to challenge the victor.";
  return { title, description, openGraph: { title, description } };
}

export default function MatchPage({ params }: PageProps<"/match/[id]">) {
  return (
    <Suspense fallback={<MatchReplayLoading />}>
      <MatchReplayView params={params} />
    </Suspense>
  );
}
