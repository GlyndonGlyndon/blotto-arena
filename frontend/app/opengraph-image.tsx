import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { SOCIAL_CARD_ALT, SOCIAL_CARD_SIZE } from "@/lib/socialCard";

// Libre Baskerville, the site's body face, as static TTFs: Satori can't read the WOFF2 that
// next/font serves, nor variable fonts. SIL Open Font License; see assets/fonts/OFL.txt.
const fontDir = join(process.cwd(), "assets/fonts");
const [baskervilleRegular, baskervilleBold] = await Promise.all([
  readFile(join(fontDir, "LibreBaskerville-Regular.ttf")),
  readFile(join(fontDir, "LibreBaskerville-Bold.ttf")),
]);

// Social preview card for every page that doesn't set its own image (LinkedIn, Slack, Discord, X).
export const alt = SOCIAL_CARD_ALT;
export const size = SOCIAL_CARD_SIZE;
export const contentType = "image/png";

const PARCHMENT = "#F5ECD7";
const PARCHMENT_DEEP = "#EFE4CC";
const INK = "#2A1F16";
const INK_SOFT = "#5A4634";
const VELLUM = "#A68B64";
const VELLUM_LIGHT = "#BFA883";
const CRIMSON = "#842020";
const PRUSSIAN = "#1D3557";

const CITADELS = [10, 15, 20, 25, 30];

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: PARCHMENT,
          padding: 22,
          fontFamily: "Libre Baskerville",
        }}
      >
        {/* Double sepia rule: heavy outer ink line, fine vellum line inside it. */}
        <div style={{ flex: 1, display: "flex", border: `4px solid ${INK}`, padding: 8 }}>
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              border: `2px solid ${VELLUM}`,
              background: `radial-gradient(ellipse at center, ${PARCHMENT} 55%, ${PARCHMENT_DEEP} 100%)`,
              position: "relative",
            }}
          >
            {/* Wax seal, top right */}
            <div
              style={{
                position: "absolute",
                top: 36,
                right: 44,
                width: 132,
                height: 132,
                borderRadius: 66,
                background: CRIMSON,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 6px 0 rgba(42, 31, 22, 0.25)",
              }}
            >
              <div
                style={{
                  width: 104,
                  height: 104,
                  borderRadius: 52,
                  border: `3px solid rgba(245, 236, 215, 0.55)`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: PARCHMENT,
                  fontSize: 64,
                  fontWeight: 700,
                }}
              >
                B
              </div>
            </div>

            <div
              style={{
                display: "flex",
                fontSize: 22,
                letterSpacing: 8,
                color: INK_SOFT,
                textTransform: "uppercase",
              }}
            >
              L&apos;Arène de Colonel Blotto
            </div>

            <div style={{ display: "flex", width: 420, height: 2, background: VELLUM_LIGHT, marginTop: 22 }} />

            <div
              style={{
                display: "flex",
                fontSize: 112,
                fontWeight: 700,
                color: INK,
                letterSpacing: -2,
                marginTop: 14,
                lineHeight: 1.05,
              }}
            >
              Blotto Arena
            </div>

            <div style={{ display: "flex", fontSize: 34, color: INK_SOFT, marginTop: 14 }}>
              Colonel Blotto AI Strategy Arena • 5 Citadels • 100 Troops
            </div>

            {/* Citadel point strip: badges grow with each citadel's value. */}
            <div style={{ display: "flex", alignItems: "flex-end", marginTop: 46 }}>
              {CITADELS.map((pts, i) => (
                <div key={pts} style={{ display: "flex", alignItems: "center" }}>
                  {i > 0 && (
                    <div style={{ display: "flex", fontSize: 28, color: VELLUM, margin: "0 14px" }}>•</div>
                  )}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: 62 + i * 8,
                      height: 62 + i * 8,
                      borderRadius: 999,
                      border: `3px solid ${i === CITADELS.length - 1 ? CRIMSON : PRUSSIAN}`,
                      background: PARCHMENT_DEEP,
                      color: i === CITADELS.length - 1 ? CRIMSON : PRUSSIAN,
                      fontSize: 26 + i * 2,
                      fontWeight: 700,
                    }}
                  >
                    {pts}
                  </div>
                </div>
              ))}
              <div
                style={{
                  display: "flex",
                  fontSize: 26,
                  fontWeight: 700,
                  letterSpacing: 4,
                  color: INK_SOFT,
                  marginLeft: 18,
                  marginBottom: 26,
                }}
              >
                PTS
              </div>
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Libre Baskerville", data: baskervilleRegular, weight: 400, style: "normal" },
        { name: "Libre Baskerville", data: baskervilleBold, weight: 700, style: "normal" },
      ],
    },
  );
}
