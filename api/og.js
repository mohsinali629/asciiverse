import { ImageResponse } from "@vercel/og";

export const config = { runtime: "edge" };

const h = (type, style, children) => ({ type, props: { style, children } });

const ASCII_ART = [
  "        .-~~~~-.",
  "     .~  @%#*+  ~.",
  "   .~  %#*+=-:.   ~.",
  "  ~  #*+=-:.  @%   ~",
  " ~  *+=-:.  @%#*    ~",
  "  ~  +=-:.  %#*+   ~",
  "   ~  =-:.  *+=-  ~",
  "     ~.  :.  .~",
  "        `-....-`",
].join("\n");

export default function handler() {
  return new ImageResponse(
    h(
      "div",
      {
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px 72px",
        backgroundColor: "#05070d",
        backgroundImage:
          "radial-gradient(circle at 85% 15%, rgba(168,85,247,0.35), transparent 45%), radial-gradient(circle at 10% 90%, rgba(0,245,212,0.25), transparent 45%)",
        color: "#f1f5f9",
        fontFamily: "sans-serif",
      },
      [
        h("div", { display: "flex", alignItems: "center", gap: 18 }, [
          h(
            "div",
            {
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 56,
              height: 56,
              borderRadius: 14,
              border: "2px solid #00f5d4",
              color: "#00f5d4",
              fontSize: 32,
              fontWeight: 700,
            },
            "A"
          ),
          h("div", { display: "flex", fontSize: 30, fontWeight: 700, letterSpacing: 2 }, "ASCIIVERSE"),
          h(
            "div",
            {
              display: "flex",
              marginLeft: 12,
              padding: "6px 14px",
              borderRadius: 999,
              border: "1px solid rgba(0,245,212,0.5)",
              color: "#00f5d4",
              fontSize: 17,
              letterSpacing: 2,
            },
            "FREE · NO SIGNUP"
          ),
        ]),
        h("div", { display: "flex", alignItems: "center", justifyContent: "space-between" }, [
          h("div", { display: "flex", flexDirection: "column", maxWidth: 640 }, [
            h(
              "div",
              { display: "flex", fontSize: 76, fontWeight: 800, lineHeight: 1.05, letterSpacing: -1 },
              "Turn pixels into ASCII art"
            ),
            h(
              "div",
              { display: "flex", marginTop: 24, fontSize: 27, lineHeight: 1.4, color: "#a8b3c7" },
              "Six styles, custom character ramps and PNG, SVG, TXT and HTML exports — processed locally in your browser."
            ),
          ]),
          h(
            "div",
            {
              display: "flex",
              padding: "36px 40px",
              borderRadius: 24,
              border: "1px solid rgba(255,255,255,0.14)",
              backgroundColor: "rgba(13,19,34,0.85)",
              color: "#00f5d4",
              fontFamily: "monospace",
              fontSize: 25,
              lineHeight: 1.35,
              whiteSpace: "pre",
            },
            ASCII_ART
          ),
        ]),
        h("div", { display: "flex", gap: 14 }, [
          ...["0 server uploads", "6 styles", "PNG · SVG · TXT · HTML"].map((label) =>
            h(
              "div",
              {
                display: "flex",
                padding: "10px 18px",
                borderRadius: 999,
                border: "1px solid rgba(255,255,255,0.16)",
                color: "#cbd5e1",
                fontSize: 20,
              },
              label
            )
          ),
        ]),
      ]
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
      },
    }
  );
}
