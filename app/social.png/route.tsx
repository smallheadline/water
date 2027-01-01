import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";
export const dynamic = "force-static";
export async function GET() {
  const icon = await readFile(
    path.join(process.cwd(), "public/icons/water-512.png"),
    "base64",
  );
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100%",
        alignItems: "center",
        justifyContent: "center",
        background: "white",
        borderTop: "24px solid #095fcc",
        color: "#092950",
      }}
    >
      <img
        src={"data:image/png;base64," + icon}
        alt=""
        width={256}
        height={256}
      />
      <div style={{ display: "flex", flexDirection: "column", marginLeft: 52 }}>
        <div
          style={{
            display: "flex",
            fontWeight: 700,
            fontSize: 150,
            letterSpacing: -6,
          }}
        >
          <span style={{ color: "#095fcc" }}>AR</span>Water
        </div>
        <div style={{ fontSize: 56 }}>Fort Smith, Arkansas</div>
      </div>
    </div>,
    { width: 1200, height: 630 },
  );
}
