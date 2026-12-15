"use client";

import { useEffect, useRef, useState } from "react";
import { MANUAL_SNIPPETS } from "@/lib/botTemplates";

// Every fact below is transcribed from the engine — keep in sync:
//   backend/engine/game.py      → _execute_bot state dict, CASTLE_VALUES, resolve_round, run_match
//   backend/engine/validator.py → validate_move
//   backend/engine/sandbox.py   → ALLOWED_IMPORTS, BLOCKED_CALLS, _compile_bot builtins, timeout

const STATE_KEYS = [
  {
    key: "round_num",
    type: "int",
    desc: "Index of the current round, starting at 0.",
    example: "0, 1, … 99",
  },
  {
    key: "my_history",
    type: "list[list[int]]",
    desc: "Every move you've played this match, oldest first.",
    example: "[[20, 20, 20, 20, 20], …]",
  },
  {
    key: "opp_history",
    type: "list[list[int]]",
    desc: "Every move your opponent has played, oldest first. Empty in round 0.",
    example: "[[0, 0, 33, 33, 34], …]",
  },
  {
    key: "my_score",
    type: "int",
    desc: "Your total points from all previous rounds.",
    example: "1450",
  },
  {
    key: "opp_score",
    type: "int",
    desc: "Your opponent's total points from all previous rounds.",
    example: "1275",
  },
];

const CITADELS = [
  { name: "The Oval", points: 10 },
  { name: "Lake Lagunita", points: 15 },
  { name: "Green Library", points: 20 },
  { name: "Hoover Tower", points: 25 },
  { name: "Main Quad", points: 30 },
];

const ALLOWED_IMPORTS = [
  "math",
  "random",
  "statistics",
  "collections",
  "itertools",
  "copy",
  "functools",
  "heapq",
  "bisect",
  "typing",
];

const SAFE_BUILTINS = [
  "abs", "all", "any", "bool", "dict", "enumerate", "float", "int", "len", "list",
  "max", "min", "range", "round", "set", "sorted", "str", "sum", "tuple", "zip",
];

const BLOCKED_CALLS = [
  "open", "exec", "eval", "compile", "__import__", "getattr", "setattr", "delattr",
  "globals", "locals", "vars", "input", "breakpoint",
];

const TABS = [
  { id: "state", label: "state & memory" },
  { id: "rules", label: "Citadels & Rules" },
  { id: "sandbox", label: "Sandbox" },
  { id: "snippets", label: "Snippets" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded bg-[#EFE4CC] px-1 py-px font-mono text-[0.85em] text-[#5C1A1A]">
      {children}
    </code>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h4 className="mb-1.5 mt-4 border-b border-[#D6C7A5] pb-1 text-xs font-bold uppercase tracking-[0.12em] text-[#6D5640] first:mt-0">
      {children}
    </h4>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for non-secure contexts where the Clipboard API is unavailable.
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1600);
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide transition ${
        copied
          ? "border-[#8FA88B] bg-[#E3EDE0] text-[#264726]"
          : "border-[#BFA883] bg-[#FBF7EB] text-[#5A4634] hover:border-[#842020] hover:text-[#842020]"
      }`}
      aria-label={copied ? "Copied" : "Copy snippet"}
    >
      {copied ? (
        <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M3 8.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <rect x="5" y="5" width="8.5" height="8.5" rx="1.5" />
          <path d="M10.5 3.5V3A1.5 1.5 0 009 1.5H3A1.5 1.5 0 001.5 3v6A1.5 1.5 0 003 10.5h.5" />
        </svg>
      )}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

function StateTab() {
  return (
    <div>
      <SectionHeading>The state dict</SectionHeading>
      <p className="mb-2 text-xs leading-relaxed text-[#5A4634]">
        A fresh copy is passed to <Code>play_round(state, memory)</Code> each round, so mutating it
        is harmless.
      </p>
      <table className="w-full text-left text-xs">
        <thead className="text-[11px] italic text-[#6D5640]">
          <tr className="border-b border-[#D6C7A5]">
            <th className="pb-1.5 pr-2 font-normal">Key · Type</th>
            <th className="pb-1.5 font-normal">Meaning · Example</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E2D5B9] align-top">
          {STATE_KEYS.map((k) => (
            <tr key={k.key}>
              <td className="py-2 pr-2">
                <div className="font-mono font-bold text-[#842020]">&quot;{k.key}&quot;</div>
                <div className="font-mono text-[11px] text-[#1D3557]">{k.type}</div>
              </td>
              <td className="py-2 text-[#3E2F22]">
                <div className="leading-snug">{k.desc}</div>
                <div className="mt-0.5 font-mono text-[11px] text-[#6D5640]">{k.example}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <SectionHeading>memory</SectionHeading>
      <ul className="space-y-1.5 text-xs leading-relaxed text-[#3E2F22]">
        <li>
          • A plain <Code>dict</Code> that starts as <Code>{"{}"}</Code> in round 0.
        </li>
        <li>• The <em>same</em> dict is passed back every round of the match, so anything you store persists.</li>
        <li>• Private to your bot. Your opponent has its own separate dict.</li>
        <li>• Starts empty again for every new match.</li>
        <li>
          • Mutate it (<Code>memory[&quot;seen&quot;] = 3</Code>). Reassigning{" "}
          <Code>memory = {"{...}"}</Code> only rebinds a local name, so the change is lost.
        </li>
      </ul>
    </div>
  );
}

function RulesTab() {
  return (
    <div>
      <SectionHeading>The five citadels</SectionHeading>
      <table className="w-full text-left text-xs">
        <thead className="text-[11px] italic text-[#6D5640]">
          <tr className="border-b border-[#D6C7A5]">
            <th className="pb-1.5 font-normal">Index</th>
            <th className="pb-1.5 font-normal">Citadel</th>
            <th className="pb-1.5 text-right font-normal">Points</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E2D5B9]">
          {CITADELS.map((c, i) => (
            <tr key={c.name}>
              <td className="py-1.5 font-mono text-[#842020]">[{i}]</td>
              <td className="py-1.5 text-[#2A1F16]">{c.name}</td>
              <td className="py-1.5 text-right font-mono font-bold text-[#1D3557]">{c.points}</td>
            </tr>
          ))}
          <tr>
            <td colSpan={2} className="py-1.5 italic text-[#6D5640]">
              Total available per round
            </td>
            <td className="py-1.5 text-right font-mono font-bold text-[#2A1F16]">100</td>
          </tr>
        </tbody>
      </table>

      <SectionHeading>Scoring</SectionHeading>
      <ul className="space-y-1.5 text-xs leading-relaxed text-[#3E2F22]">
        <li>• Whoever sends more troops to a citadel wins its points that round.</li>
        <li>
          • <strong className="text-[#9A6B26]">Stalemate:</strong> equal troops (including{" "}
          <Code>0</Code> vs <Code>0</Code>) means <em>neither</em> side scores that citadel.
        </li>
        <li>• Points add up across all rounds (100 per match in the Workshop). The higher total wins.</li>
      </ul>

      <SectionHeading>Return contract</SectionHeading>
      <ul className="space-y-1.5 text-xs leading-relaxed text-[#3E2F22]">
        <li>
          • A <Code>list</Code> (not a tuple) of exactly <strong>5</strong> values.
        </li>
        <li>
          • Each value an <Code>int</Code> ≥ 0. No <Code>float</Code> (even <Code>20.0</Code>), no{" "}
          <Code>bool</Code>, no negatives.
        </li>
        <li>
          • The values must sum to <strong>exactly 100</strong>.
        </li>
      </ul>

      <div className="mt-3 rounded-xl border border-[#B97A76] bg-[#F2DFDA]/70 px-3 py-2 text-xs leading-relaxed text-[#761C1C]">
        <strong>Forfeit:</strong> an invalid move or an uncaught exception in{" "}
        <Code>play_round</Code> ends the match on that round, and your opponent wins regardless of
        score. If both bots fail in the same round, the match is a tie.
      </div>
    </div>
  );
}

function SandboxTab() {
  return (
    <div>
      <SectionHeading>Allowed imports</SectionHeading>
      <div className="flex flex-wrap gap-1.5">
        {ALLOWED_IMPORTS.map((m) => (
          <span
            key={m}
            className="rounded-md border border-[#A8B4C2] bg-[#E8EDF1] px-2 py-0.5 font-mono text-[11px] text-[#1D3557]"
          >
            {m}
          </span>
        ))}
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-[#5A4634]">
        Both <Code>import random</Code> and <Code>from collections import Counter</Code> styles
        work. Any other module, and relative imports, are rejected before your bot runs.
      </p>

      <SectionHeading>Time limit</SectionHeading>
      <p className="text-xs leading-relaxed text-[#3E2F22]">
        The <strong>whole match</strong> (both bots, every round) must finish within{" "}
        <strong className="font-mono">2.0s</strong>. That limit is not per round. If it&apos;s
        exceeded, the match is aborted with a timeout error and no result. Avoid unbounded loops.
      </p>

      <SectionHeading>Built-ins available</SectionHeading>
      <p className="mb-1.5 text-xs leading-relaxed text-[#5A4634]">
        Only these names exist. Everything else, including <Code>print</Code>,{" "}
        <Code>isinstance</Code>, <Code>map</Code>, <Code>filter</Code> and <Code>reversed</Code>,
        raises <Code>NameError</Code> and forfeits the match.
      </p>
      <p className="font-mono text-[11px] leading-relaxed text-[#2A1F16]">
        {SAFE_BUILTINS.join("  ")}
      </p>

      <SectionHeading>Blocked</SectionHeading>
      <ul className="space-y-1.5 text-xs leading-relaxed text-[#3E2F22]">
        <li>
          • Calls to:{" "}
          <span className="font-mono text-[11px] text-[#761C1C]">{BLOCKED_CALLS.join(", ")}</span>
        </li>
        <li>
          • Any dunder name or attribute, e.g. <Code>x.__class__</Code> or <Code>__builtins__</Code>.
        </li>
        <li>
          • <Code>.format()</Code> / <Code>.format_map()</Code>: use an f-string instead, e.g.{" "}
          <Code>f&quot;{"{score}"}&quot;</Code>.
        </li>
        <li>
          • String annotations such as <Code>x: &quot;list[int]&quot;</Code>: write <Code>x: list[int]</Code>.
        </li>
        <li>
          • Frame introspection (<Code>gi_frame</Code>, <Code>f_back</Code>, …) and private module
          attributes (<Code>random._os</Code>). <Code>typing</Code> exposes only hint names like{" "}
          <Code>Any</Code>, <Code>List</Code>, <Code>Optional</Code>.
        </li>
        <li>
          • Each bot gets its own <Code>random</Code> generator: seeding or patching it never
          affects your opponent.
        </li>
        <li>• No file or network I/O: there&apos;s no <Code>open</Code> and no <Code>os</Code>/<Code>socket</Code> imports.</li>
        <li>
          • The code must define <Code>def play_round(state, memory):</Code>.
        </li>
      </ul>
    </div>
  );
}

function SnippetsTab() {
  return (
    <div className="space-y-3.5">
      {MANUAL_SNIPPETS.map((s) => (
        <div key={s.title} className="rounded-xl border border-[#D6C7A5] bg-[#FBF7EB]/80">
          <div className="flex items-start justify-between gap-2 px-3 pt-2.5">
            <div>
              <div className="text-xs font-bold text-[#2A1F16]">{s.title}</div>
              <div className="text-[11px] italic leading-snug text-[#6D5640]">{s.blurb}</div>
            </div>
            <CopyButton text={s.code} />
          </div>
          <pre className="mt-2 overflow-x-auto border-t border-[#E2D5B9] bg-[#F7F0DC] px-3 py-2.5 font-mono text-[11px] leading-relaxed text-[#2A1F16]">
            {s.code}
          </pre>
        </div>
      ))}
    </div>
  );
}

interface FieldManualProps {
  onClose: () => void;
}

export default function FieldManual({ onClose }: FieldManualProps) {
  const [tab, setTab] = useState<TabId>("state");

  return (
    <aside
      aria-label="Tactical Field Manual"
      className="parchment-folio flex max-h-[520px] flex-col overflow-hidden rounded-[22px] lg:h-full lg:max-h-none"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#D5C2A1] bg-[#EAE0C9]/80 px-4 py-2">
        <div className="flex items-baseline gap-2">
          <span className="font-script text-2xl leading-none text-[#842020]">Manuel du Stratège</span>
          <span className="hidden text-[11px] italic text-[#6D5640] sm:inline">Field Manual</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Field Manual"
          className="rounded-full p-1 text-[#6D5640] transition hover:bg-[#DCCDAE] hover:text-[#842020]"
        >
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <div role="tablist" aria-label="Field Manual sections" className="flex gap-1 overflow-x-auto border-b border-[#D6C7A5] px-3 pt-2">
        {TABS.map((t) => {
          const active = t.id === tab;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`-mb-px whitespace-nowrap rounded-t-lg border px-2.5 py-1 text-[11px] font-bold tracking-wide transition ${
                active
                  ? "border-[#D6C7A5] border-b-[#F7F0DC] bg-[#F7F0DC] text-[#842020]"
                  : "border-transparent text-[#6D5640] hover:text-[#2A1F16]"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto bg-[#F7F0DC]/60 px-4 py-3">
        {tab === "state" && <StateTab />}
        {tab === "rules" && <RulesTab />}
        {tab === "sandbox" && <SandboxTab />}
        {tab === "snippets" && <SnippetsTab />}
      </div>
    </aside>
  );
}
