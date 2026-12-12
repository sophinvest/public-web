// Schematic site map of the Edgewood Center storage yard (SOP-12979). TENANT-PROTECTED AREA ONLY:
// never include it on a public page. `occupancy` (free/rented) is passed only by the sign-up picking screen
// (SOP-12993), which a visitor reaches only after entering their details, never by the home page.
//
// Layout is a schematic, not a survey. Sources: appraisal aerial (1943 Old US 66, p.30 plat), appraisal subject photos,
// inspection report photos (door numbers 10, 11, 13, 14, 20; "north row").
//  CONFIRMED: two parallel storage buildings behind the retail strip, drive up the left side, entrance from Old US 66,
//             door labels are plain numbers (admin calls them S1..S20), units 10, 11, 13, 14, 20 are in the NORTH row.
//  INFERRED:  S1-S9 south row, S10-S20 north row, numbering rises west to east, doors face the drive, retail suite order A-E.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SOUTH = Array.from({ length: 9 }, (_, i) => i + 1);   // S1..S9
const NORTH = Array.from({ length: 11 }, (_, i) => i + 10); // S10..S20
const CELL = 52, H = 58;

// "S5", "s5", 5, "Unit 5" -> 5; anything else -> null
function unitNumber(v) {
  const m = String(v ?? "").match(/^\s*(?:unit\s*)?s?\s*(\d{1,2})\s*$/i);
  const n = m ? Number(m[1]) : null;
  return n >= 1 && n <= 20 ? n : null;
}

// opts.highlight: one unit (tenant's own). opts.occupancy: { 5: "rented", 7: "free" } (sign-up picking screen only).
// opts.pick: free units become buttons (class "pick") the picking screen's script can click.
function siteMapSvg(opts = {}) {
  const hi = unitNumber(opts.highlight), occ = opts.occupancy || null, pick = !!(opts.pick && occ);
  const x0 = 170, yN = 96, yS = 226;
  const unit = (n, x, y, doorsDown) => {
    const state = occ ? occ[n] : null;
    const fill = n === hi ? "#1f8a84" : state === "rented" ? "#cfd8e0" : state === "free" ? "#e6f4f3" : "#dbe9f2";
    const ink = n === hi ? "#fff" : state === "rented" ? "#7d8b98" : "#12263f";
    const clickable = pick && state === "free";
    const door = `<rect x="${x + 8}" y="${doorsDown ? y + H - 6 : y}" width="${CELL - 16}" height="6" rx="2" fill="${n === hi ? "#fff" : "#8aa2b4"}"/>`;
    return `<g data-unit="S${n}"${clickable ? ` class="pick" role="button" tabindex="0" aria-label="Choose unit S${n}" style="cursor:pointer"` : ""}><rect x="${x}" y="${y}" width="${CELL}" height="${H}" rx="4" fill="${fill}" stroke="${n === hi ? "#12263f" : clickable ? "#1f8a84" : "#7d95a8"}" stroke-width="${n === hi ? 3 : clickable ? 2.5 : 1.5}"/>${door}<text x="${x + CELL / 2}" y="${y + H / 2 + 5}" text-anchor="middle" font-family="Space Grotesk,Inter,sans-serif" font-weight="600" font-size="15" fill="${ink}">S${n}</text></g>`;
  };
  const north = NORTH.map((n, i) => unit(n, x0 + i * CELL, yN, true)).join("");  // doors on the drive (south) side
  const south = SOUTH.map((n, i) => unit(n, x0 + i * CELL, yS, false)).join(""); // doors on the drive (north) side
  const retail = ["A", "B", "C", "D", "E"].map((l, i) => `<g><rect x="${330 + i * 68}" y="372" width="68" height="64" fill="#fff" stroke="#7d95a8" stroke-width="1.5"/><text x="${364 + i * 68}" y="410" text-anchor="middle" font-family="Space Grotesk,Inter,sans-serif" font-weight="600" font-size="16" fill="#12263f">${l}</text></g>`).join("");
  const label = (x, y, t, extra = "") => `<text x="${x}" y="${y}" font-family="Inter,sans-serif" font-size="12" fill="#5f7186" ${extra}>${esc(t)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 520" role="img" aria-label="${hi ? `Site map: your unit S${hi}` : "Site map of the storage units"}" style="width:100%;height:auto;background:#fbfcfd">
<rect x="0" y="0" width="800" height="520" fill="#fbfcfd"/>
<rect x="90" y="60" width="670" height="410" rx="10" fill="#f1f5f7" stroke="#c9d6df" stroke-dasharray="6 5"/>
<rect x="0" y="470" width="800" height="50" fill="#e1e7ec"/><rect x="0" y="492" width="800" height="3" fill="#fff" opacity=".7"/>
${label(560, 512, "OLD US 66", 'font-weight="700" letter-spacing="2"')}
<rect x="100" y="150" width="50" height="320" fill="#e8eef2" stroke="#c4d0d9"/>
<rect x="150" y="150" width="${NORTH.length * CELL}" height="68" fill="#e8eef2"/>
${label(180, 190, "Drive between the rows (doors face the drive)")}
<defs><marker id="ar" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 Z" fill="#12263f"/></marker></defs>
<path d="M125 462 V240" stroke="#12263f" stroke-width="2.5" marker-end="url(#ar)" fill="none"/>
${label(164, 348, "Entrance from Old US 66", 'font-weight="700"')}${label(164, 366, "Drive up the left side")}
${label(x0, yN - 12, "NORTH ROW · S10–S20", 'font-weight="700"')}
${label(x0, yS + H + 20, "SOUTH ROW · S1–S9", 'font-weight="700"')}
${north}${south}
<rect x="330" y="366" width="340" height="6" fill="#8aa2b4"/>
${retail}
${label(330, 456, "Retail strip, suites A–E (order inferred)")}
<g transform="translate(730 38)"><path d="M0 22 L10 0 L20 22 L10 16 Z" fill="#12263f"/><text x="10" y="-6" text-anchor="middle" font-family="Space Grotesk,Inter,sans-serif" font-weight="700" font-size="14" fill="#12263f">N</text></g>
${label(20, 40, "Schematic, not to scale", 'font-style="italic"')}
</svg>`;
}
module.exports = { siteMapSvg, unitNumber, SOUTH, NORTH };
