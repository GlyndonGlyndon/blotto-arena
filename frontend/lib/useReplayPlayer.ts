"use client";

import { useCallback, useEffect, useState } from "react";

const TICK_MS = 35;

/** Round-by-round playback state for a replay of `totalRounds` rounds. */
export function useReplayPlayer(totalRounds: number) {
  const [currentRoundIndex, setCurrentRoundIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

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
    }, TICK_MS);
    return () => clearInterval(id);
  }, [isPlaying, totalRounds]);

  /** Rewinds to round 1 and autoplays when there's more than one round to show. */
  const restart = useCallback((rounds: number) => {
    setCurrentRoundIndex(0);
    setIsPlaying(rounds > 1);
  }, []);

  const togglePlay = useCallback(() => {
    if (totalRounds === 0) return;
    if (isPlaying) {
      setIsPlaying(false);
    } else {
      setCurrentRoundIndex((i) => (i >= totalRounds - 1 ? 0 : i));
      setIsPlaying(true);
    }
  }, [isPlaying, totalRounds]);

  const scrub = useCallback(
    (idx: number) => {
      setIsPlaying(false);
      setCurrentRoundIndex(Math.max(0, Math.min(totalRounds - 1, idx)));
    },
    [totalRounds],
  );

  return { currentRoundIndex, isPlaying, restart, togglePlay, scrub };
}
