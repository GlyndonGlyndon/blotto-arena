"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { saveOwnedBot, useOwnedBots } from "@/lib/ownedBots";

const MANUAL = "manual";

const INPUT =
  "w-full rounded-2xl border border-[#BFA883] bg-[#FAF3E4] px-4 py-2 text-sm text-[#2A1F16] placeholder:text-[#9A856B] focus:border-[#842020] focus:outline-none";
const LABEL = "mb-1 block text-xs italic text-[#5A4634]";

interface EnlistmentFolioProps {
  /** The Workshop editor's current code, submitted on enlist or update. */
  code: string;
  stanfordDorms: string[];
  openAffiliations: string[];
  /** Widen to a three-column layout when the Field Manual takes the full row. */
  wide: boolean;
  /** Called after a successful enlist/update with a status line; the page refreshes ledgers. */
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export default function EnlistmentFolio({
  code,
  stanfordDorms,
  openAffiliations,
  wide,
  onSuccess,
  onError,
}: EnlistmentFolioProps) {
  const [mode, setMode] = useState<"enlist" | "update">("enlist");
  const [busy, setBusy] = useState(false);

  // Enlist mode
  const [botName, setBotName] = useState("");
  const [author, setAuthor] = useState("");
  const [dorm, setDorm] = useState("");
  const effectiveDorm = dorm || stanfordDorms[0] || openAffiliations[0] || "";
  const [newKey, setNewKey] = useState<{ id: number; name: string; key: string; saved: boolean } | null>(null);

  // Update mode
  const ownedBots = useOwnedBots();
  const [choice, setChoice] = useState<string | null>(null);
  const selection = choice ?? (ownedBots[0] ? String(ownedBots[0].id) : MANUAL);
  const selectedOwned = ownedBots.find((b) => String(b.id) === selection);
  const [manualId, setManualId] = useState("");
  const [manualKey, setManualKey] = useState("");
  const [resetElo, setResetElo] = useState(false);

  const fail = (err: unknown, fallback: string) => onError(err instanceof Error ? err.message : fallback);

  async function handleEnlist() {
    const created = await api.submitBot(botName, author, effectiveDorm, code);
    const saved = saveOwnedBot({
      id: created.id,
      name: created.name,
      dorm: created.dorm,
      commanderKey: created.commander_key,
    });
    setNewKey({ id: created.id, name: created.name, key: created.commander_key, saved });
    setBotName("");
    onSuccess(`Enlisted "${created.name}" for ${created.dorm} at ${created.elo} Elo.`);
  }

  async function handleUpdate() {
    const botId = selectedOwned ? selectedOwned.id : Number(manualId);
    const key = selectedOwned ? selectedOwned.commanderKey : manualKey.trim();
    if (!Number.isInteger(botId) || botId <= 0) {
      onError("Enter a valid Bot ID.");
      return;
    }
    try {
      const updated = await api.updateBot(botId, code, key, resetElo);
      // Remember manually unlocked bots so next time they're one click away.
      saveOwnedBot({ id: updated.id, name: updated.name, dorm: updated.dorm, commanderKey: key });
      setChoice(String(updated.id));
      setManualKey("");
      setResetElo(false);
      onSuccess(
        updated.elo_reset
          ? `Resealed "${updated.name}" with new orders. Elo reset to ${updated.elo} and record cleared.`
          : `Resealed "${updated.name}" with new orders. Elo preserved at ${updated.elo}.`,
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 403 && selectedOwned) {
        onError(`The saved Commander Key for "${selectedOwned.name}" was rejected. Enter it manually.`);
      } else {
        throw err;
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "enlist") await handleEnlist();
      else await handleUpdate();
    } catch (err) {
      fail(err, mode === "enlist" ? "Submission failed." : "Update failed.");
    } finally {
      setBusy(false);
    }
  }

  const grid = wide ? "space-y-4 lg:grid lg:grid-cols-3 lg:gap-4 lg:space-y-0" : "space-y-4";

  return (
    <form
      onSubmit={handleSubmit}
      className={`parchment-folio ${wide ? "lg:col-span-12" : "lg:col-span-4"} flex flex-col justify-between rounded-[28px] p-6`}
    >
      <div className="space-y-4">
        <div className="border-b border-[#D5C2A1] pb-3">
          <p className="font-script text-3xl leading-none text-[#842020]">Enrôlement</p>
          <h2 className="mt-1 text-lg font-bold text-[#2A1F16]">
            {mode === "enlist" ? "Enlist a Ranked Bot" : "Update an Enlisted Bot"}
          </h2>
        </div>

        {/* Mode toggle */}
        <div role="group" aria-label="Enlistment mode" className="flex rounded-full border border-[#BFA883] bg-[#EFE4CC] p-0.5 text-xs font-bold">
          {(
            [
              ["enlist", "Enlist New Bot"],
              ["update", "Update Existing Bot"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
              className={`flex-1 rounded-full px-3 py-1.5 tracking-wide transition ${
                mode === value ? "bg-[#842020] text-[#F6EBD4] shadow-sm" : "text-[#4A3828] hover:text-[#842020]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {newKey && (
          <CommanderKeyBanner
            name={newKey.name}
            id={newKey.id}
            keyValue={newKey.key}
            saved={newKey.saved}
            onDismiss={() => setNewKey(null)}
          />
        )}

        {mode === "enlist" ? (
          <div className={grid}>
            <div>
              <label htmlFor="bot-name" className={LABEL}>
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
                className={INPUT}
              />
            </div>
            <div>
              <label htmlFor="bot-author" className={LABEL}>
                Commander / Name
              </label>
              <input
                id="bot-author"
                required
                minLength={2}
                maxLength={40}
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Your Name"
                className={INPUT}
              />
            </div>
            <div>
              <label htmlFor="bot-dorm" className={LABEL}>
                Dorm / Affiliation
              </label>
              <select id="bot-dorm" value={effectiveDorm} onChange={(e) => setDorm(e.target.value)} className={INPUT}>
                <optgroup label="Stanford Residences">
                  {stanfordDorms.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Open Affiliations">
                  {openAffiliations.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          </div>
        ) : (
          <div className={grid}>
            <div>
              <label htmlFor="owned-bot" className={LABEL}>
                Your Regiment
              </label>
              <select id="owned-bot" value={selection} onChange={(e) => setChoice(e.target.value)} className={INPUT}>
                {ownedBots.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.name} (#{b.id}, {b.dorm})
                  </option>
                ))}
                <option value={MANUAL}>Enter Bot ID &amp; Commander Key…</option>
              </select>
              {selectedOwned && (
                <p className="mt-1 font-mono text-[11px] text-[#6D5640]">
                  Key on file: {selectedOwned.commanderKey.slice(0, 7)}••••
                </p>
              )}
            </div>

            {!selectedOwned && (
              <>
                <div>
                  <label htmlFor="manual-bot-id" className={LABEL}>
                    Bot ID
                  </label>
                  <input
                    id="manual-bot-id"
                    required
                    inputMode="numeric"
                    pattern="[0-9]+"
                    value={manualId}
                    onChange={(e) => setManualId(e.target.value)}
                    placeholder="42"
                    className={`${INPUT} font-mono`}
                  />
                </div>
                <div>
                  <label htmlFor="manual-key" className={LABEL}>
                    Commander Key
                  </label>
                  <input
                    id="manual-key"
                    required
                    autoComplete="off"
                    spellCheck={false}
                    value={manualKey}
                    onChange={(e) => setManualKey(e.target.value)}
                    placeholder="BLOTTO-XXXX-XXXX-XXXX"
                    className={`${INPUT} font-mono uppercase placeholder:normal-case`}
                  />
                </div>
              </>
            )}

            <label className="flex items-start gap-2 text-xs text-[#3E2F22]">
              <input
                type="checkbox"
                checked={resetElo}
                onChange={(e) => setResetElo(e.target.checked)}
                className="mt-0.5 accent-[#842020]"
              />
              <span>
                Reset Elo to 1200
                <span className="block italic text-[#6D5640]">
                  Clears wins, losses and ties. Leave unchecked to keep your standing.
                </span>
              </span>
            </label>
          </div>
        )}
      </div>

      <div className="mt-6 space-y-2">
        <button
          type="submit"
          disabled={busy}
          className="prussian-button w-full rounded-full py-2.5 text-xs font-bold tracking-wide text-[#F6EBD4] transition disabled:opacity-50"
        >
          {busy ? "Sealing…" : mode === "enlist" ? "Seal & Submit to Arena" : "Reseal with Current Code"}
        </button>
        {mode === "update" && (
          <p className="text-center text-[11px] italic text-[#6D5640]">
            Submits the code in the Workshop editor above.
          </p>
        )}
      </div>
    </form>
  );
}

function CommanderKeyBanner({
  name,
  id,
  keyValue,
  saved,
  onDismiss,
}: {
  name: string;
  id: number;
  keyValue: string;
  saved: boolean;
  onDismiss: () => void;
}) {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function handleCopy() {
    setCopied((await copyText(keyValue)) ? "copied" : "failed");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied("idle"), 2200);
  }

  return (
    <div role="status" className="relative rounded-2xl border-2 border-double border-[#842020]/70 bg-[#FBF7EB] px-4 py-3 text-[#2A1F16]">
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss Commander Key notice"
        className="absolute right-2 top-1.5 px-1 text-lg leading-none text-[#6D5640] hover:text-[#842020]"
      >
        ×
      </button>
      <p className="font-script text-xl leading-none text-[#842020]">Clef du Commandant</p>
      <p className="mt-1 pr-4 text-xs text-[#3E2F22]">
        Commander Key for <strong>{name}</strong> <span className="font-mono">(#{id})</span>:
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <code className="select-all rounded-md border border-[#D6C7A5] bg-[#F5ECD7] px-2 py-1 font-mono text-sm font-bold tracking-wider text-[#842020]">
          {keyValue}
        </code>
        <button
          type="button"
          onClick={handleCopy}
          className="wax-button rounded-full px-3 py-1 text-[11px] font-bold tracking-wide text-[#F6EBD4]"
        >
          {copied === "copied" ? "Copied!" : "Copy Key"}
        </button>
      </div>
      <p className="mt-2 text-[11px] italic leading-snug text-[#5A4634]">
        Save this key to update your bot&apos;s strategy later from any device. It is shown only once
        {saved ? " (also remembered in this browser)." : "; this browser could not store it."}
        {copied === "failed" && " Copy was blocked: select the key and copy it manually."}
      </p>
    </div>
  );
}
