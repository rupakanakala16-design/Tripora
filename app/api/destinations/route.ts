import { NextResponse } from "next/server";

const destinations = [
  { id: "dolomites", name: "Dolomites", region: "Northern Alps, Italy", highlight: "Dramatic limestone spires glowing in warm alpine amber light" },
  { id: "kyoto", name: "Kyoto Arashiyama", region: "Kansai, Japan", highlight: "Atmospheric cedar forests with quiet lantern-lit stone pathways" },
  { id: "patagonia", name: "Torres del Paine", region: "Magallanes, Chile", highlight: "Turquoise glacial lakes reflecting early morning golden sunbursts" },
  { id: "sahara", name: "Erg Chebbi", region: "Merzouga, Morocco", highlight: "Endless sculpted terracotta dunes casting long cinematic shadows" },
];

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q")?.trim().toLowerCase();
  const result = q ? destinations.filter((d) => [d.name, d.region, d.highlight].some((s) => s.toLowerCase().includes(q))) : destinations;
  return NextResponse.json({ destinations: result });
}