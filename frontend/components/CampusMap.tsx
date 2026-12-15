"use client";

import { useState } from "react";
import type { RoundRecord } from "@/lib/api";

interface CampusMapProps {
  activeRound?: RoundRecord | null;
  totalRounds?: number;
  currentRoundIndex?: number;
  isPlaying?: boolean;
  onTogglePlay?: () => void;
  onScrub?: (index: number) => void;
  botAName?: string;
  botBName?: string;
}

interface CastleLocation {
  index: number;
  name: string;
  frenchName: string;
  pts: number;
  x: number;
  y: number;
  subtitle: string;
}

const CASTLES: CastleLocation[] = [
  {
    index: 0,
    name: "The Oval",
    frenchName: "L'Ovale du Nord",
    pts: 10,
    x: 500,
    y: 138,
    subtitle: "Northern lawn commanding the entrance from Palm Drive",
  },
  {
    index: 1,
    name: "Lake Lagunita",
    frenchName: "Lac de Lagunita",
    pts: 20,
    x: 205,
    y: 318,
    subtitle: "Western basin nestled against the hachured foothills",
  },
  {
    index: 2,
    name: "Green Library",
    frenchName: "Bibliothèque Verte",
    pts: 30,
    x: 695,
    y: 292,
    subtitle: "Eastern archive flanking the academic avenues",
  },
  {
    index: 3,
    name: "Hoover Tower",
    frenchName: "Tour de Hoover",
    pts: 40,
    x: 782,
    y: 196,
    subtitle: "High eastern watchtower surveying the entire valley",
  },
  {
    index: 4,
    name: "Main Quad",
    frenchName: "La Grande Cour",
    pts: 50,
    x: 500,
    y: 282,
    subtitle: "Central stone citadel & seat of Memorial Church",
  },
];

// Engraved tree clusters for the Arboretum and campus groves
const TREE_CLUSTERS: [number, number, number][] = [
  [388, 56, 11], [414, 68, 10], [442, 60, 12], [466, 74, 9],
  [542, 74, 10], [568, 58, 12], [596, 68, 11], [628, 60, 12], [656, 72, 10],
  [330, 108, 10], [362, 116, 11], [392, 106, 9],
  [616, 110, 10], [650, 116, 12], [682, 104, 10],
  [104, 200, 10], [122, 224, 11], [98, 240, 9],
  [856, 132, 11], [880, 152, 12], [866, 178, 10],
  [325, 384, 10], [358, 392, 11], [616, 392, 9], [648, 396, 10],
];

const OWNER_COLORS = { A: "#842020", B: "#1D3557", TIE: "#9A6B26" } as const;

function CastleCitadel({
  castle,
  active,
  onSelect,
  troopsA,
  troopsB,
}: {
  castle: CastleLocation;
  active: boolean;
  onSelect: () => void;
  troopsA?: number;
  troopsB?: number;
}) {
  const hasRound = troopsA !== undefined && troopsB !== undefined;
  const owner: "A" | "B" | "TIE" | null = hasRound
    ? troopsA > troopsB
      ? "A"
      : troopsB > troopsA
      ? "B"
      : "TIE"
    : null;
  const ownerColor = owner ? OWNER_COLORS[owner] : null;
  const accent = ownerColor ?? (active ? "#842020" : null);
  const fillTint = ownerColor
    ? `${ownerColor}2B`
    : active
    ? "rgba(132, 32, 32, 0.16)"
    : "rgba(148, 114, 68, 0.11)";
  return (
    <g
      transform={`translate(${castle.x}, ${castle.y})`}
      onClick={onSelect}
      onMouseEnter={onSelect}
      className="cursor-pointer"
    >
      {/* Vauban-inspired octagonal star bastion footprint */}
      <path
        d="M0 -40 L12 -22 L34 -24 L24 -4 L42 10 L20 18 L22 38 L0 26 L-22 38 L-20 18 L-42 10 L-24 -4 L-34 -24 L-12 -22 Z"
        fill={fillTint}
        stroke={accent ?? "rgba(92, 70, 46, 0.45)"}
        strokeWidth={accent ? 1.5 : 0.9}
        strokeLinejoin="round"
      />

      {/* Soft engraved radial ring */}
      <circle
        r={active ? 46 : 38}
        fill="none"
        stroke={accent ?? "rgba(104, 80, 52, 0.28)"}
        strokeWidth={active ? 1.2 : 0.8}
        strokeDasharray="3 3"
      />

      {/* Hand-drawn 18th-century castle / fortress rendering */}
      <g transform="translate(-26, -32) scale(1.06)">
        <ellipse cx="25" cy="45" rx="22" ry="6" fill="rgba(42, 31, 22, 0.22)" />

        <path
          d="M5 42 V24 H10 V27 H15 V24 H35 V27 H40 V24 H45 V42 Z"
          fill="#DFCFAF"
          stroke="#35271A"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />

        <path
          d="M3 42 V19 L8.5 11 L14 19 V42 Z M36 42 V19 L41.5 11 L47 19 V42 Z"
          fill="#EDE0C4"
          stroke="#35271A"
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
        <path d="M3 19 H14 M36 19 H47" stroke="#35271A" strokeWidth="1" />

        <path
          d="M15 42 V13 H19 V10 H23 V13 H27 V10 H31 V13 H35 V42 Z"
          fill="#F6EBD4"
          stroke="#35271A"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />

        <path
          d="M18 19 H22 M28 22 H32 M17 28 H21 M29 31 H33"
          stroke="#8C7355"
          strokeWidth="0.7"
        />

        <path d="M8.5 24 V29 M41.5 24 V29 M25 18 V23" stroke="#35271A" strokeWidth="1.2" />
        <path d="M21 42 V33 C21 29.5 29 29.5 29 33 V42 Z" fill="#4B3726" />

        <path d="M25 10 V1" stroke="#35271A" strokeWidth="1.2" />
        <path d="M25 1 Q32 3 38 2 L34 5.5 L38 8.5 Q32 7.5 25 8 Z" fill={ownerColor ?? "#842020"} />
      </g>

      {/* Wax Seal Point Token */}
      <g transform="translate(27, -25)">
        <circle r="15.5" fill="rgba(42, 31, 22, 0.22)" transform="translate(1.5, 2)" />
        <circle r="14.5" fill="#842020" stroke="#611515" strokeWidth="1.2" />
        <circle
          r="11.5"
          fill="none"
          stroke="rgba(246, 235, 212, 0.55)"
          strokeWidth="0.9"
          strokeDasharray="2 1.5"
        />
        <text textAnchor="middle" dy="4" fill="#F6EBD4" fontSize="11" fontWeight="700">
          {castle.pts}
        </text>
      </g>

      {/* Replay troop badge */}
      {hasRound && (
        <g transform="translate(0, -48)" pointerEvents="none">
          <rect
            x="-32"
            y="-10"
            width="64"
            height="20"
            rx="10"
            fill="#F6EEDB"
            fillOpacity="0.96"
            stroke={ownerColor ?? "#9E8462"}
            strokeWidth="1.2"
          />
          <text textAnchor="middle" dy="4" fontSize="11" fontWeight="700" fill="#2A1F16">
            <tspan fill={OWNER_COLORS.A}>{troopsA}</tspan>
            <tspan fill="#7A684E" fontWeight="400"> v </tspan>
            <tspan fill={OWNER_COLORS.B}>{troopsB}</tspan>
          </text>
        </g>
      )}

      {/* Widened Ribbon Scroll Nameplate */}
      <g transform="translate(0, 31)">
        <path
          d="M-68 -9 Q-72 0 -68 11 Q0 14 68 11 Q72 0 68 -9 Q0 -12 -68 -9 Z"
          fill="#F6EEDB"
          fillOpacity="0.95"
          stroke={accent ?? "#9E8462"}
          strokeWidth={accent ? 1.3 : 1}
        />
        <text
          textAnchor="middle"
          dy="4"
          fill="#2A1F16"
          fontSize="11"
          fontWeight={active ? "700" : "400"}
        >
          {castle.name}
        </text>
      </g>
    </g>
  );
}

export default function CampusMap({
  activeRound = null,
  totalRounds = 0,
  currentRoundIndex = 0,
  isPlaying = false,
  onTogglePlay,
  onScrub,
  botAName = "Bot A",
  botBName = "Bot B",
}: CampusMapProps = {}) {
  const [selected, setSelected] = useState<CastleLocation>(CASTLES[4]);

  const horizTicks = Array.from({ length: 20 }, (_, i) => i);
  const vertTicks = Array.from({ length: 10 }, (_, i) => i);

  return (
    <section className="parchment-folio rounded-[30px] p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <p className="font-script text-3xl leading-none text-[#842020]">
            Carte Militaire du Campus
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#2A1F16] sm:text-2xl">
            The Five Citadels
          </h2>
        </div>

        <div className="rounded-full border border-[#BFA883] bg-[#EAE0C9]/90 px-4 py-1.5 text-xs text-[#4A3828] shadow-inner">
          Inspecting: <strong className="text-[#842020]">{selected.name}</strong>{" "}
          <span className="italic text-[#6D5640]">({selected.frenchName})</span> · index{" "}
          <strong>[{selected.index}]</strong> · <strong>{selected.pts} pts</strong>
        </div>
      </div>

      {/* Engraved Cartographic Map Frame */}
      <div className="overflow-hidden rounded-[22px] border border-[#A68B64] bg-[#E3D4B6] shadow-[inset_0_0_24px_rgba(42,31,22,0.18)]">
        <svg
          viewBox="0 0 1000 460"
          className="h-auto w-full select-none"
          role="img"
          aria-label="Detailed 18th-century cartographic aerial map of campus showing the five Blotto castles"
        >
          <defs>
            <radialGradient id="atlasVellum" cx="50%" cy="48%" r="72%">
              <stop offset="0%" stopColor="#F5ECD7" />
              <stop offset="68%" stopColor="#E9DAB9" />
              <stop offset="100%" stopColor="#D7C39B" />
            </radialGradient>

            <filter id="mapPaperNoise" x="0%" y="0%" width="100%" height="100%">
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.7"
                numOctaves="3"
                result="noise"
              />
              <feColorMatrix
                type="matrix"
                values="0.3 0 0 0 0.25  0 0.26 0 0 0.18  0 0 0.18 0 0.08  0 0 0 0.10 0"
              />
            </filter>
          </defs>

          {/* Base Vellum */}
          <rect width="1000" height="460" fill="url(#atlasVellum)" />

          {/* Radiating Portolan Rhumb Lines */}
          <g stroke="rgba(122, 95, 62, 0.14)" strokeWidth="0.75">
            <line x1="905" y1="365" x2="40" y2="365" />
            <line x1="905" y1="365" x2="905" y2="25" />
            <line x1="905" y1="365" x2="120" y2="25" />
            <line x1="905" y1="365" x2="460" y2="25" />
            <line x1="905" y1="365" x2="680" y2="25" />
            <line x1="905" y1="365" x2="25" y2="180" />
            <line x1="905" y1="365" x2="25" y2="285" />
          </g>

          {/* San Francisquito Creek */}
          <path
            d="M20 52 C110 38, 175 74, 260 56 C355 36, 425 46, 515 36 C630 24, 740 58, 865 40 C920 32, 955 48, 982 42"
            fill="none"
            stroke="#8BA09B"
            strokeWidth="7"
            strokeLinecap="round"
            opacity="0.45"
          />
          <path
            d="M20 52 C110 38, 175 74, 260 56 C355 36, 425 46, 515 36 C630 24, 740 58, 865 40 C920 32, 955 48, 982 42"
            fill="none"
            stroke="#5D746F"
            strokeWidth="1.2"
            strokeDasharray="10 4"
            opacity="0.7"
          />
          <text
            x="725"
            y="33"
            fill="#5D746F"
            fontSize="9.5"
            fontStyle="italic"
            opacity="0.88"
          >
            Ruisseau de San Francisquito
          </text>

          {/* Southwestern Hachured Foothills & Tiny Dish Engraving */}
          <g opacity="0.62">
            <path
              d="M25 395 Q115 348 215 385 T425 398 T640 412 T845 402"
              fill="none"
              stroke="#8B704E"
              strokeWidth="1.3"
            />
            <path
              d="M25 422 Q135 375 255 408 T495 425 T745 432"
              fill="none"
              stroke="#9D8360"
              strokeWidth="1"
            />
            <path
              d="M52 387 L48 402 M66 382 L63 398 M82 377 L80 394 M98 373 L97 390 M114 371 L114 388 M130 372 L131 389 M146 374 L148 391 M162 378 L165 394 M178 382 L182 397 M305 394 L303 410 M322 396 L321 412 M340 398 L340 414 M358 399 L359 415 M376 400 L378 416 M542 406 L540 420 M560 409 L559 423 M578 412 L578 426 M596 413 L597 427"
              stroke="#8A6E4D"
              strokeWidth="0.9"
            />
            {/* Miniature Dish perched on the western ridge */}
            <g transform="translate(88, 368)">
              <path d="M-8 -4 Q0 6 8 -4" fill="none" stroke="#5A4634" strokeWidth="1.4" />
              <line x1="0" y1="1" x2="0" y2="9" stroke="#5A4634" strokeWidth="1.2" />
              <line x1="-4" y1="9" x2="4" y2="9" stroke="#5A4634" strokeWidth="1.1" />
              <line x1="0" y1="-1" x2="2" y2="-7" stroke="#842020" strokeWidth="0.9" />
            </g>
            <text x="116" y="427" fill="#6E573E" fontSize="9.5" fontStyle="italic">
              The Dish · Les Contreforts
            </text>
          </g>

          {/* Engraved Arboretum & Campus Tree Canopies */}
          <g fill="#BFC7A9" fillOpacity="0.55" stroke="#6F7A5B" strokeWidth="0.9">
            {TREE_CLUSTERS.map(([cx, cy, r], idx) => (
              <g key={idx}>
                <circle cx={cx} cy={cy} r={r} />
                <circle cx={cx + r * 0.55} cy={cy - r * 0.25} r={r * 0.65} />
                <circle cx={cx - r * 0.45} cy={cy + r * 0.25} r={r * 0.58} />
              </g>
            ))}
          </g>

          {/* Lake Lagunita */}
          <g>
            <path
              d="M118 308 C110 258, 198 242, 258 274 C308 302, 286 364, 218 372 C152 380, 124 348, 118 308 Z"
              fill="#BCCAC6"
              fillOpacity="0.7"
              stroke="#647B76"
              strokeWidth="1.4"
            />
            <path
              d="M132 308 C126 270, 196 256, 248 282 C288 304, 270 352, 214 358 C162 364, 138 338, 132 308 Z"
              fill="none"
              stroke="#7A928C"
              strokeWidth="0.85"
              strokeDasharray="6 3"
            />
            <path
              d="M148 310 C145 284, 198 274, 236 294 C264 308, 252 340, 212 344 C174 348, 152 330, 148 310 Z"
              fill="none"
              stroke="#7A928C"
              strokeWidth="0.7"
              opacity="0.75"
            />
          </g>

          {/* Palm Drive Boulevard */}
          <path d="M500 22 L500 132" stroke="#C2AC86" strokeWidth="20" opacity="0.65" />
          <path d="M491 22 L491 118 M509 22 L509 118" stroke="#856B4B" strokeWidth="1" />
          <path d="M500 22 L500 120" stroke="#755D40" strokeWidth="1" strokeDasharray="4 4" />

          {/* The Oval Terraced Meadow */}
          <ellipse
            cx="500"
            cy="142"
            rx="72"
            ry="32"
            fill="#C7D0B2"
            fillOpacity="0.68"
            stroke="#7A8664"
            strokeWidth="1.3"
          />
          <ellipse
            cx="500"
            cy="142"
            rx="58"
            ry="23"
            fill="none"
            stroke="#8F9B78"
            strokeWidth="0.8"
            strokeDasharray="4 3"
          />

          {/* Campus Mall & Historic Walkways */}
          <g fill="none" stroke="#9B815D" strokeLinecap="round">
            <path d="M500 174 L500 232" strokeWidth="8" opacity="0.48" />
            <path d="M500 174 L500 232" strokeWidth="1.1" strokeDasharray="5 4" stroke="#6E573E" />

            <path d="M165 232 Q360 226 500 226 T840 222" strokeWidth="6" opacity="0.42" />
            <path d="M165 232 Q360 226 500 226 T840 222" strokeWidth="1" strokeDasharray="6 4" stroke="#755D40" />

            <path d="M268 312 Q378 308 438 292" strokeWidth="4" opacity="0.45" />
            <path d="M565 290 Q632 294 695 292" strokeWidth="4" opacity="0.45" />

            <path d="M562 246 Q675 215 782 196" strokeWidth="3.5" opacity="0.45" />
            <path d="M708 272 Q755 242 782 206" strokeWidth="3" opacity="0.4" />

            {/* Bike paths converging into the Circle of Death */}
            <path d="M555 322 Q575 340 594 354" strokeWidth="2.5" opacity="0.5" />
            <path d="M640 318 Q618 338 594 354" strokeWidth="2.5" opacity="0.5" />
            <path d="M594 354 Q594 385 568 402" strokeWidth="2.5" opacity="0.45" />
          </g>

          {/* Circle of Death Engraved Bike Roundabout */}
          <g transform="translate(594, 354)">
            <circle r="10.5" fill="#E9DAB9" stroke="#842020" strokeWidth="1.2" strokeDasharray="3 2" />
            <circle r="4.5" fill="rgba(132, 32, 32, 0.18)" stroke="#842020" strokeWidth="0.9" />
            {/* Tiny crossed bicycle hazard X */}
            <path d="M-2 -2 L2 2 M2 -2 L-2 2" stroke="#842020" strokeWidth="0.9" />
          </g>

          {/* Main Quad Architectural Footprint + Memorial Church */}
          <g>
            <rect
              x="426"
              y="236"
              width="148"
              height="96"
              rx="14"
              fill="#DFCEAE"
              stroke="#8A704E"
              strokeWidth="1.4"
            />
            <rect
              x="444"
              y="250"
              width="112"
              height="68"
              rx="9"
              fill="#EBE0C6"
              stroke="#9D8360"
              strokeWidth="1"
              strokeDasharray="3 2"
            />
            <path
              d="M494 300 H506 V310 H516 V320 H506 V330 H494 V320 H484 V310 H494 Z"
              fill="#CBB590"
              stroke="#6E573E"
              strokeWidth="1"
            />
          </g>

          {/* Green Library Winged Footprint */}
          <path
            d="M662 268 H730 V318 H708 V304 H684 V318 H662 Z"
            fill="#DFCEAE"
            stroke="#8A704E"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />

          {/* Hoover Tower Plinth */}
          <rect
            x="756"
            y="174"
            width="52"
            height="46"
            rx="8"
            fill="#DFCEAE"
            stroke="#8A704E"
            strokeWidth="1.2"
          />

          {/* Small Italic Cartographic Landmarks & Campus Lore */}
          <g fontSize="9.5" fontStyle="italic" fill="#634E39" opacity="0.9">
            <text x="518" y="64">
              Allée des Palmiers
            </text>
            <text x="646" y="92" textAnchor="middle" fill="#546043">
              L&apos;Arboretum
            </text>
            <text x="352" y="84" textAnchor="middle" fill="#5D4A36">
              The Mausoleum
            </text>
            <text x="336" y="158" textAnchor="middle" fill="#7A3E32">
              Tour Group Crossing
            </text>
            <text x="180" y="206" textAnchor="middle">
              Engineering Quad
            </text>
            <text x="634" y="198" textAnchor="middle" fill="#546043">
              Meyer Green
            </text>
            <text x="886" y="276" textAnchor="middle" fill="#7A3E32">
              Llaga
            </text>
            <text x="358" y="354" textAnchor="middle">
              White Plaza &amp; The Claw
            </text>
            <text x="594" y="378" textAnchor="middle" fill="#842020" fontWeight="700">
              Circle of Death
            </text>
            <text x="488" y="410" textAnchor="middle">
              The Row
            </text>
          </g>

          {/* Resized Ornate Top-Left Cartouche (All text comfortably inside inner border) */}
          <g transform="translate(32, 30)">
            <path
              d="M16 6 Q122 -6 228 6 Q244 14 240 48 Q244 82 228 90 Q122 102 16 90 Q0 82 4 48 Q0 14 16 6 Z"
              fill="#F5ECD8"
              fillOpacity="0.95"
              stroke="#7A5F3E"
              strokeWidth="1.4"
            />
            <path
              d="M22 12 Q122 2 222 12 Q234 18 232 48 Q234 78 222 84 Q122 94 22 84 Q10 78 12 48 Q10 18 22 12 Z"
              fill="none"
              stroke="#B2966D"
              strokeWidth="0.9"
              strokeDasharray="3 2"
            />
            <text
              x="122"
              y="40"
              textAnchor="middle"
              fill="#842020"
              fontSize="26"
              style={{ fontFamily: "var(--font-pinyon), cursive" }}
            >
              Plan de la Ferme
            </text>
            <text
              x="122"
              y="58"
              textAnchor="middle"
              fill="#3A2B1E"
              fontSize="7.5"
              letterSpacing="0.9"
            >
              CINQ CITADELLES · 100 TROUPES
            </text>
            <text
              x="122"
              y="73"
              textAnchor="middle"
              fill="#6D5640"
              fontSize="7.8"
              fontStyle="italic"
            >
              Levée Topographique de l&apos;Arène
            </text>
          </g>

          {/* 16-Point Compass Rose */}
          <g transform="translate(905, 365)" opacity="0.82">
            <circle r="34" fill="#EFE4CC" fillOpacity="0.65" stroke="#6E573E" strokeWidth="1" />
            <circle r="29" fill="none" stroke="#8C7355" strokeWidth="0.7" strokeDasharray="2 2" />
            <path
              d="M0 -22 L5 -5 L22 0 L5 5 L0 22 L-5 5 L-22 0 L-5 -5 Z"
              fill="#B39871"
              stroke="#5A4634"
              strokeWidth="0.7"
              transform="rotate(45)"
            />
            <path d="M0 -30 L5.5 -5.5 L0 0 Z" fill="#842020" />
            <path d="M0 -30 L-5.5 -5.5 L0 0 Z" fill="#F5ECD8" stroke="#5A4634" strokeWidth="0.7" />
            <path d="M0 30 L5.5 5.5 L0 0 Z" fill="#5A4634" />
            <path d="M0 30 L-5.5 5.5 L0 0 Z" fill="#F5ECD8" stroke="#5A4634" strokeWidth="0.7" />
            <path d="M30 0 L5.5 5.5 L0 0 Z" fill="#5A4634" />
            <path d="M30 0 L5.5 -5.5 L0 0 Z" fill="#F5ECD8" stroke="#5A4634" strokeWidth="0.7" />
            <path d="M-30 0 L-5.5 -5.5 L0 0 Z" fill="#5A4634" />
            <path d="M-30 0 L-5.5 5.5 L0 0 Z" fill="#F5ECD8" stroke="#5A4634" strokeWidth="0.7" />
            <circle r="3.5" fill="#842020" stroke="#F5ECD8" strokeWidth="0.8" />
            <text y="-37" textAnchor="middle" fontSize="10" fontWeight="700" fill="#842020">
              N
            </text>
            <text y="45" textAnchor="middle" fontSize="8.5" fill="#5A4634">
              S
            </text>
            <text x="41" y="3" textAnchor="middle" fontSize="8.5" fill="#5A4634">
              E
            </text>
            <text x="-42" y="3" textAnchor="middle" fontSize="8.5" fill="#5A4634">
              O
            </text>
          </g>

          {/* Scale Bar */}
          <g transform="translate(662, 418)" opacity="0.75">
            <text x="65" y="-5" textAnchor="middle" fontSize="8" fontStyle="italic" fill="#5A4634">
              Échelle en Pas d&apos;Infanterie
            </text>
            <rect x="0" y="0" width="26" height="4.5" fill="#5A4634" />
            <rect x="26" y="0" width="26" height="4.5" fill="#F5ECD8" stroke="#5A4634" strokeWidth="0.7" />
            <rect x="52" y="0" width="26" height="4.5" fill="#5A4634" />
            <rect x="78" y="0" width="26" height="4.5" fill="#F5ECD8" stroke="#5A4634" strokeWidth="0.7" />
            <rect x="104" y="0" width="26" height="4.5" fill="#5A4634" />
            <text x="0" y="13" fontSize="7.5" fill="#5A4634">0</text>
            <text x="65" y="13" textAnchor="middle" fontSize="7.5" fill="#5A4634">250</text>
            <text x="130" y="13" textAnchor="end" fontSize="7.5" fill="#5A4634">500</text>
          </g>

          {/* Render the 5 Castle Fortresses */}
          {CASTLES.map((castle) => (
            <CastleCitadel
              key={castle.name}
              castle={castle}
              active={selected.index === castle.index}
              onSelect={() => setSelected(castle)}
              troopsA={activeRound?.alloc_a[castle.index]}
              troopsB={activeRound?.alloc_b[castle.index]}
            />
          ))}

          {/* Subtle Paper Grain Overlay inside Map */}
          <rect width="1000" height="460" filter="url(#mapPaperNoise)" pointerEvents="none" />

          {/* Engraved Double Cartographic Neatline Border */}
          <g pointerEvents="none">
            <rect
              x="8"
              y="8"
              width="984"
              height="444"
              rx="10"
              fill="none"
              stroke="#5A4634"
              strokeWidth="1.5"
            />
            <rect
              x="16"
              y="16"
              width="968"
              height="428"
              rx="6"
              fill="none"
              stroke="#7A5F3E"
              strokeWidth="1"
            />
            {horizTicks.map((i) => (
              <g key={`h-${i}`}>
                {i % 2 === 0 && (
                  <>
                    <rect x={16 + i * 48.4} y="10" width="48.4" height="5" fill="rgba(90, 70, 52, 0.45)" />
                    <rect x={16 + i * 48.4} y="445" width="48.4" height="5" fill="rgba(90, 70, 52, 0.45)" />
                  </>
                )}
              </g>
            ))}
            {vertTicks.map((i) => (
              <g key={`v-${i}`}>
                {i % 2 === 0 && (
                  <>
                    <rect x="10" y={16 + i * 42.8} width="5" height="42.8" fill="rgba(90, 70, 52, 0.45)" />
                    <rect x="985" y={16 + i * 42.8} width="5" height="42.8" fill="rgba(90, 70, 52, 0.45)" />
                  </>
                )}
              </g>
            ))}
          </g>
        </svg>
      </div>

      {/* Replay Controls */}
      {activeRound && totalRounds > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-[#C4AE89] bg-[#F3E9D4]/80 px-4 py-2.5">
          <button
            type="button"
            onClick={onTogglePlay}
            className="wax-button rounded-full px-4 py-1.5 text-xs font-bold tracking-wide text-[#F6EBD4]"
          >
            {isPlaying
              ? "Pause"
              : currentRoundIndex >= totalRounds - 1
              ? "Replay"
              : "Play"}
          </button>
          <input
            type="range"
            min={0}
            max={Math.max(0, totalRounds - 1)}
            value={currentRoundIndex}
            onChange={(e) => onScrub?.(Number(e.target.value))}
            aria-label="Replay round"
            className="min-w-32 flex-1 accent-[#842020]"
          />
          <span className="font-mono text-xs text-[#4A3828]">
            Round {currentRoundIndex + 1} / {totalRounds}
          </span>
          <span className="text-xs text-[#4A3828]">
            <strong style={{ color: OWNER_COLORS.A }}>{botAName}: +{activeRound.score_a}</strong>
            {" | "}
            <strong style={{ color: OWNER_COLORS.B }}>{botBName}: +{activeRound.score_b}</strong>
          </span>
        </div>
      )}

      {/* Caption & Quick-Select Castle Pills */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 px-1">
        <p className="text-sm italic text-[#5A4634]">
          <span className="not-italic font-bold text-[#2A1F16]">{selected.name}</span> ({selected.pts} pts) —{" "}
          {selected.subtitle}.
        </p>

        <div className="flex flex-wrap gap-1.5">
          {CASTLES.map((c) => (
            <button
              key={c.name}
              type="button"
              onClick={() => setSelected(c)}
              className={`rounded-full border px-3 py-1 text-xs transition ${
                selected.index === c.index
                  ? "border-[#842020] bg-[#842020] text-[#F6EBD4]"
                  : "border-[#C4AE89] bg-[#EFE4CC]/80 text-[#4A3828] hover:bg-[#E5D5B5]"
              }`}
            >
              [{c.index}] {c.name} · {c.pts}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
