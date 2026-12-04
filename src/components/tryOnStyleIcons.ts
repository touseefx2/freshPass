/**
 * Portrait drawings for the try-on style pickers (beard + makeup), so a
 * customer who doesn't know a style's name can see what it looks like.
 * Plain SVG strings → rendered with SvgXml (each icon is its own document,
 * so the ids inside never clash).
 */

/* --------------------------------- Shared --------------------------------- */

/** react-native-svg is safest with every clipPath inside <defs> */
const wrapClipPaths = (xml: string) =>
  xml.replace(/<clipPath[\s\S]*?<\/clipPath>/g, (m) => `<defs>${m}</defs>`);

const BG = `<radialGradient id="bg" cx="50%" cy="38%" r="70%"><stop offset="0" stop-color="#FBF7EF"/><stop offset="1" stop-color="#EDE3D1"/></radialGradient>`;
const SKIN = `<radialGradient id="skin" cx="44%" cy="38%" r="62%"><stop offset="0" stop-color="#F6CFAD"/><stop offset="0.7" stop-color="#E6B08A"/><stop offset="1" stop-color="#D49A72"/></radialGradient>`;
const NECK = `<linearGradient id="neck" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B9805B"/><stop offset="0.45" stop-color="#D49E78"/><stop offset="1" stop-color="#DDA882"/></linearGradient>`;
const EAR = "#D9A27B";
const EAR_IN = "#BF8460";
const IRIS = "#4A2F22";
const LASH = "#1C1310";

/** Almond eye with white, iris and a catch-light */
const eyeShape = (cx: number, y: number, w: number, h: number) => {
  const d = `M${cx - w} ${y} Q${cx} ${y - h * 1.25} ${cx + w} ${y} Q${cx} ${y + h} ${cx - w} ${y} Z`;
  const id = `eye${Math.round(cx)}`;
  return (
    `<path d="${d}" fill="#FFFDF9"/>` +
    `<clipPath id="${id}"><path d="${d}"/></clipPath>` +
    `<g clip-path="url(#${id})"><circle cx="${cx}" cy="${y - 0.2}" r="${h * 0.78}" fill="${IRIS}"/><circle cx="${cx}" cy="${y - 0.2}" r="${h * 0.38}" fill="#140C08"/></g>` +
    `<circle cx="${cx + 0.8}" cy="${y - 1}" r="0.65" fill="#FFFFFF"/>`
  );
};

/* ---------------------------------- Beard --------------------------------- */

const HAIR_M = `<linearGradient id="hairM" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4B3326"/><stop offset="1" stop-color="#24170F"/></linearGradient>`;
const BEARD_FILL = `<linearGradient id="beard" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3D2A1F"/><stop offset="1" stop-color="#22160F"/></linearGradient>`;
const BEARD_FADE = `<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2E1F16" stop-opacity="0.05"/><stop offset="0.45" stop-color="#2E1F16" stop-opacity="0.55"/><stop offset="0.8" stop-color="#2A1C14" stop-opacity="1"/></linearGradient>`;
const stubbleDots = (gap: number, r: number) =>
  `<pattern id="dots" width="${gap}" height="${gap}" patternUnits="userSpaceOnUse"><circle cx="${gap / 2}" cy="${gap / 2}" r="${r}" fill="#2A1C14"/><circle cx="0" cy="0" r="${r}" fill="#2A1C14"/></pattern>`;

const M_FACE =
  "M50 17 C35.5 17 30.5 29 30.5 42.5 C30.5 58.5 37.5 74.5 50 76.5 C62.5 74.5 69.5 58.5 69.5 42.5 C69.5 29 64.5 17 50 17 Z";

// Beard areas (top edge = moustache line, mouth is drawn on top)
const FULL =
  "M30.6 42 L34.6 42 C35 51 37.5 57.5 43 60.5 C46.5 59 53.5 59 57 60.5 C62.5 57.5 65 51 65.4 42 L69.4 42 C70.5 62 64.5 80 50 86 C35.5 80 29.5 62 30.6 42 Z";
const LONG =
  "M30.6 42 L34.6 42 C35 51 37.5 57.5 43 60.5 C46.5 59 53.5 59 57 60.5 C62.5 57.5 65 51 65.4 42 L69.4 42 C71.5 64 67 88 50 99 C33 88 28.5 64 30.6 42 Z";
const BOXED =
  "M31.2 47 L35 47 L41.2 60.5 C46.5 59 53.5 59 58.8 60.5 L65 47 L68.8 47 C68.8 63 63 77.5 50 81.5 C37 77.5 31.2 63 31.2 47 Z";
const MUSTACHE =
  "M41.2 63.6 C43.4 59.8 47.6 60.2 50 61.8 C52.4 60.2 56.6 59.8 58.8 63.6 C56 64.8 53 64.3 50 64.3 C47 64.3 44 64.8 41.2 63.6 Z";
const BIG_MUSTACHE =
  "M38.6 66.5 C39.6 58.4 47 58.6 50 60.8 C53 58.6 60.4 58.4 61.4 66.5 C57.8 65.4 54 64.6 50 64.6 C46 64.6 42.2 65.4 38.6 66.5 Z";
const CURLED_MUSTACHE =
  "M38.6 60.8 C40.4 63.6 44.2 60 50 62 C55.8 60 59.6 63.6 61.4 60.8 C61.2 64.6 56.4 65.4 50 64.5 C43.6 65.4 38.8 64.6 38.6 60.8 Z";
const SOUL_PATCH = "M47.9 71.4 L52.1 71.4 L50.8 76.6 L49.2 76.6 Z";
const GOATEE =
  "M41.4 63 C39.8 70.5 42.5 79 50 81 C57.5 79 60.2 70.5 58.6 63 C55 60.8 45 60.8 41.4 63 Z";
const VANDYKE_CHIN =
  "M45.2 71.6 C47.2 72.8 52.8 72.8 54.8 71.6 C55.3 77.5 53 83.5 50 86.6 C47 83.5 44.7 77.5 45.2 71.6 Z";

/** Little hair strokes so filled beards read as hair, not a flat shape */
const hairTexture = (clipId: string, top: number, bottom: number) => {
  let strokes = "";
  for (let y = top; y <= bottom; y += 3.2) {
    for (let x = 30; x <= 70; x += 3) {
      const off = ((y * 7 + x * 3) % 5) / 5; // fixed jitter (same every render)
      const xx = x + off * 1.5;
      const tilt = xx < 50 ? 0.7 : -0.7;
      strokes += `M${xx.toFixed(1)} ${y.toFixed(1)} l${tilt} 2.2 `;
    }
  }
  return `<path d="${strokes}" stroke="#6A4A37" stroke-opacity="0.55" stroke-width="0.55" stroke-linecap="round" clip-path="url(#${clipId})"/>`;
};

const beardLayer = (slug: string) => {
  const solid = (d: string, id: string, top: number, bottom: number) =>
    `<clipPath id="${id}"><path d="${d}"/></clipPath><path d="${d}" fill="url(#beard)"/>${hairTexture(id, top, bottom)}`;
  // Stubble = dotted skin, kept inside the face
  const stubble = (gap: number, r: number, wash: number) =>
    `<defs>${stubbleDots(gap, r)}</defs><clipPath id="sc"><path d="${M_FACE}"/></clipPath><g clip-path="url(#sc)"><path d="${FULL}" fill="#3A281D" fill-opacity="${wash}"/><path d="${FULL}" fill="url(#dots)"/></g>`;
  switch (slug) {
    case "mustache":
      return solid(MUSTACHE, "c1", 59, 66);
    case "soul-patch":
      return solid(SOUL_PATCH, "c1", 70, 78);
    case "goatee":
      return solid(GOATEE, "c1", 60, 82) + solid(MUSTACHE, "c2", 59, 66);
    case "van-dyke":
      return (
        solid(CURLED_MUSTACHE, "c1", 59, 66) + solid(VANDYKE_CHIN, "c2", 70, 88)
      );
    case "light-stubble":
      return stubble(1.6, 0.28, 0.1);
    case "heavy-stubble":
      return stubble(1.2, 0.36, 0.3);
    case "light-beard":
      return `<clipPath id="c1"><path d="${FULL}"/></clipPath><path d="${FULL}" fill="url(#beard)" fill-opacity="0.6"/>${hairTexture("c1", 42, 86)}`;
    case "full-beard":
      return solid(FULL, "c1", 42, 86);
    case "beardstache":
      return stubble(1.4, 0.32, 0.18) + solid(BIG_MUSTACHE, "c1", 58, 67);
    case "faded-beard":
      return `<defs>${BEARD_FADE}</defs><clipPath id="c1"><path d="${FULL}"/></clipPath><path d="${FULL}" fill="url(#fade)"/>${hairTexture("c1", 58, 86)}`;
    case "short-boxed-beard":
      return solid(BOXED, "c1", 47, 82);
    case "long-beard":
      return solid(LONG, "c1", 42, 100);
    default:
      return ""; // clean-shaven
  }
};

export const beardIconXml = (slug: string) =>
  wrapClipPaths(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 9 80 80">
  <defs>${BG}${SKIN}${NECK}${HAIR_M}${BEARD_FILL}</defs>
  <rect x="0" y="0" width="100" height="100" fill="url(#bg)"/>
  <path d="M10 100 C12 86 27 81 39 79 L61 79 C73 81 88 86 90 100 Z" fill="#283618"/>
  <path d="M39 79 C42 84 58 84 61 79" stroke="#3E5226" stroke-width="2.4" fill="none"/>
  <path d="M41 64 L41 81 Q50 86 59 81 L59 64 Z" fill="url(#neck)"/>
  <ellipse cx="30.4" cy="47" rx="3.9" ry="6.4" fill="${EAR}"/>
  <path d="M30.6 43.5 Q28.4 47 30.4 50.6" stroke="${EAR_IN}" stroke-width="1" fill="none" stroke-linecap="round"/>
  <ellipse cx="69.6" cy="47" rx="3.9" ry="6.4" fill="${EAR}"/>
  <path d="M69.4 43.5 Q71.6 47 69.6 50.6" stroke="${EAR_IN}" stroke-width="1" fill="none" stroke-linecap="round"/>
  <path d="${M_FACE}" fill="url(#skin)"/>
  <path d="M30 41.5 C27.5 23.5 37.5 10.5 52 10.5 C64.5 10.5 73.5 19.5 70.6 37 L70 41.5 C68.8 34 66.6 29 63.6 26.6 C56.4 28.8 45.6 27 38.4 23.4 C34.6 27.6 31.6 33.6 30 41.5 Z" fill="url(#hairM)"/>
  <path d="M40 15.5 Q51 11.5 62 16.5 M44 19 Q53 15.5 61 20" stroke="#7A5641" stroke-width="0.9" stroke-opacity="0.7" fill="none" stroke-linecap="round"/>
  <path d="M36.6 42.6 Q41 39.6 45.6 41.6 L45.4 42.9 Q41 41.4 36.8 43.8 Z" fill="#2E1F16"/>
  <path d="M63.4 42.6 Q59 39.6 54.4 41.6 L54.6 42.9 Q59 41.4 63.2 43.8 Z" fill="#2E1F16"/>
  ${eyeShape(41.2, 48, 4.2, 2.8)}
  ${eyeShape(58.8, 48, 4.2, 2.8)}
  <path d="M50 49 L48 56.4 Q50 58 52 56.4" stroke="#BE855F" stroke-width="1.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <ellipse cx="38" cy="58" rx="4" ry="2.2" fill="#E89C82" fill-opacity="0.18"/>
  <ellipse cx="62" cy="58" rx="4" ry="2.2" fill="#E89C82" fill-opacity="0.18"/>
  ${beardLayer(slug)}
  <path d="M44.6 67 Q47 65.6 50 66.2 Q53 65.6 55.4 67 Q50 67.7 44.6 67 Z" fill="#A85F50"/>
  <path d="M44.6 67 Q50 67.7 55.4 67 Q53.5 70 50 70.2 Q46.5 70 44.6 67 Z" fill="#C27A68"/>
</svg>`);

/* --------------------------------- Makeup --------------------------------- */

type MakeupLook = {
  lid?: string; // eyeshadow colour
  lidOpacity?: number;
  outerLid?: string; // second shade on the outer corner
  smokey?: boolean; // shadow also under the eye, bigger
  shimmer?: boolean; // light shine on the centre of the lid
  liner?: "thin" | "wing" | "fox" | "bold";
  lashes?: "soft" | "full";
  kajal?: boolean; // dark lower lash line
  brows?: "soft" | "bold";
  blush?: string;
  blushOpacity?: number;
  blushRound?: boolean; // doll circles
  noseFlush?: boolean;
  freckles?: boolean;
  contour?: number; // strength of cheek contour
  bronzer?: number; // warm wash over the face
  glow?: number; // highlight strength
  lip: string;
  lipDark?: string; // shade for the lower part of the lip
  lipLiner?: string;
  gloss?: boolean;
  matte?: boolean; // no lip shine
  glitter?: boolean;
  bindi?: string;
};

const MAKEUP_LOOKS: Record<string, MakeupLook> = {
  "clean-girl": {
    brows: "bold",
    blush: "#F09A86",
    blushOpacity: 0.3,
    glow: 0.9,
    lip: "#DD9585",
    gloss: true,
  },
  "soft-glam": {
    lid: "#C8965A",
    lidOpacity: 0.85,
    shimmer: true,
    liner: "wing",
    lashes: "soft",
    blush: "#E39582",
    blushOpacity: 0.3,
    glow: 0.5,
    lip: "#C88878",
    matte: true,
  },
  "bronze-smokey": {
    lid: "#6B3E26",
    lidOpacity: 0.9,
    smokey: true,
    liner: "thin",
    lashes: "soft",
    contour: 0.25,
    lip: "#C38C79",
  },
  "bold-red-lip": {
    liner: "thin",
    lashes: "soft",
    lip: "#C8142A",
    lipDark: "#9C0E1F",
    matte: true,
  },
  "glass-skin": {
    glow: 1.3,
    blush: "#F3A3A3",
    blushOpacity: 0.25,
    lip: "#C24A73",
    lipDark: "#8E2450",
    gloss: true,
  },
  "fox-eye": {
    lid: "#B58266",
    lidOpacity: 0.55,
    liner: "fox",
    lashes: "soft",
    contour: 0.2,
    lip: "#C88A7A",
  },
  "90s-supermodel": {
    lid: "#7A4F38",
    lidOpacity: 0.8,
    smokey: true,
    liner: "thin",
    contour: 0.45,
    brows: "soft",
    lip: "#A1604F",
    lipLiner: "#55281F",
    matte: true,
  },
  "full-glam": {
    lid: "#E5BE8A",
    lidOpacity: 0.95,
    outerLid: "#6E3552",
    shimmer: true,
    liner: "bold",
    lashes: "full",
    contour: 0.35,
    glow: 0.7,
    blush: "#D97C82",
    blushOpacity: 0.3,
    lip: "#86203F",
    lipDark: "#5E1129",
  },
  bridal: {
    lid: "#D69A86",
    lidOpacity: 0.9,
    shimmer: true,
    liner: "thin",
    lashes: "full",
    blush: "#F2A0AE",
    blushOpacity: 0.38,
    glow: 0.9,
    lip: "#E595A1",
    gloss: true,
  },
  "baby-pink": {
    lid: "#F3A3C3",
    lidOpacity: 0.95,
    shimmer: true,
    blush: "#F5A0C0",
    blushOpacity: 0.5,
    lip: "#EF98B7",
    gloss: true,
  },
  airbrushed: {
    lid: "#B78A70",
    lidOpacity: 0.55,
    liner: "thin",
    contour: 0.6,
    glow: 0.8,
    lip: "#C67E70",
    matte: true,
  },
  "doll-makeup": {
    lid: "#F7B6CF",
    lidOpacity: 0.75,
    lashes: "full",
    blush: "#FF7FAA",
    blushOpacity: 0.6,
    blushRound: true,
    lip: "#F0478A",
    gloss: true,
  },
  grunge: {
    lid: "#231A1F",
    lidOpacity: 0.9,
    smokey: true,
    kajal: true,
    liner: "thin",
    lip: "#5A1C33",
    lipDark: "#3A0F20",
    matte: true,
  },
  "sunkissed-bronze": {
    lid: "#C58646",
    lidOpacity: 0.8,
    shimmer: true,
    bronzer: 0.4,
    contour: 0.3,
    glow: 1,
    lip: "#C57E5F",
    gloss: true,
  },
  "strawberry-girl": {
    blush: "#F2546A",
    blushOpacity: 0.5,
    noseFlush: true,
    freckles: true,
    lip: "#F0607E",
    gloss: true,
  },
  "mob-wife": {
    lid: "#7C5233",
    lidOpacity: 0.8,
    liner: "wing",
    lashes: "full",
    brows: "bold",
    bronzer: 0.25,
    contour: 0.5,
    lip: "#6C2725",
    lipLiner: "#3A1412",
    matte: true,
  },
  "party-night": {
    lid: "#8A55D6",
    lidOpacity: 0.95,
    outerLid: "#4B2A8A",
    liner: "wing",
    lashes: "full",
    glitter: true,
    lip: "#97204F",
    lipDark: "#6A1236",
  },
  "mehndi-festive": {
    lid: "#D9A933",
    lidOpacity: 0.95,
    outerLid: "#178A8A",
    shimmer: true,
    liner: "wing",
    kajal: true,
    lashes: "soft",
    bindi: "#B3123E",
    lip: "#C2185B",
    lipDark: "#8E0F43",
  },
};

const HAIR_W = `<linearGradient id="hairW" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5A3B2C"/><stop offset="1" stop-color="#2B1B14"/></linearGradient>`;
const EYE_Y = 48;
const W_FACE =
  "M50 19.5 C36.5 19.5 31.5 32 31.5 45.5 C31.5 61 38.8 76 50 78 C61.2 76 68.5 61 68.5 45.5 C68.5 32 63.5 19.5 50 19.5 Z";

const eye = (cx: number, look: MakeupLook) => {
  const s = cx < 50 ? -1 : 1; // towards the outer corner
  const o = (dx: number) => +(cx + s * dx).toFixed(2);
  const y = EYE_Y;
  let out = "";
  if (look.lid) {
    const op = look.lidOpacity ?? 0.8;
    const top = look.smokey ? y - 7.4 : y - 6;
    out += `<path d="M${o(-6)} ${y} C${o(-5)} ${top} ${o(5)} ${top - 1} ${o(look.smokey ? 8.4 : 7.2)} ${y - 0.6} C${o(4)} ${y - 2.8} ${o(-4)} ${y - 2.8} ${o(-6)} ${y} Z" fill="${look.lid}" fill-opacity="${op}"/>`;
    if (look.outerLid) {
      out += `<path d="M${o(1.2)} ${y - 2.6} C${o(3)} ${top - 0.4} ${o(6.2)} ${top} ${o(7.6)} ${y - 0.7} C${o(5.6)} ${y - 1.9} ${o(3.4)} ${y - 2.8} ${o(1.2)} ${y - 2.6} Z" fill="${look.outerLid}"/>`;
    }
    if (look.shimmer) {
      out += `<ellipse cx="${o(-0.5)}" cy="${y - 4.2}" rx="2" ry="0.9" fill="#FFFFFF" fill-opacity="0.55"/>`;
    }
    if (look.smokey) {
      out += `<path d="M${o(-5)} ${y + 1.6} C${o(-2)} ${y + 4.6} ${o(5)} ${y + 4.2} ${o(8)} ${y} C${o(5)} ${y + 2.1} ${o(-2)} ${y + 2.7} ${o(-5)} ${y + 1.6} Z" fill="${look.lid}" fill-opacity="${op * 0.75}"/>`;
    }
  }
  out += eyeShape(cx, y, 5, 3.3);
  // Upper lash line / liner
  const lw = look.liner === "bold" ? 1.7 : look.liner ? 1.15 : 0.85;
  let end = `${o(5)} ${y}`;
  if (look.liner === "wing" || look.liner === "bold")
    end = `${o(5)} ${y} L${o(8.6)} ${y - 3}`;
  if (look.liner === "fox") end = `${o(5)} ${y} L${o(10.2)} ${y - 4.2}`;
  out += `<path d="M${o(-5)} ${y} Q${cx} ${y - 4.2} ${end}" stroke="${LASH}" stroke-width="${lw}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (look.liner === "fox") {
    out += `<path d="M${o(-5)} ${y} L${o(-7.2)} ${y + 1.3}" stroke="${LASH}" stroke-width="1" stroke-linecap="round"/>`;
  }
  if (look.kajal) {
    out += `<path d="M${o(-4.6)} ${y + 0.6} Q${cx} ${y + 3.6} ${o(5)} ${y}" stroke="${LASH}" stroke-width="1.05" fill="none" stroke-linecap="round"/>`;
  }
  if (look.lashes) {
    const len = look.lashes === "full" ? 2.8 : 1.8;
    const sw = look.lashes === "full" ? 0.9 : 0.7;
    [0.6, 2.2, 3.7, 4.9].forEach((dx) => {
      const yy = y - 3.3 + dx * 0.55;
      out += `<path d="M${o(dx)} ${yy.toFixed(2)} q${s * len * 0.2} ${-len * 0.7} ${s * len * 0.7} ${-len}" stroke="${LASH}" stroke-width="${sw}" fill="none" stroke-linecap="round"/>`;
    });
  }
  // Brow
  const bw = look.brows === "bold" ? 2.2 : look.brows === "soft" ? 1.2 : 1.6;
  out += `<path d="M${o(-5)} ${y - 8.6} Q${o(1)} ${y - 11.8} ${o(6.8)} ${y - 9}" stroke="#3B271D" stroke-width="${bw}" fill="none" stroke-linecap="round"/>`;
  if (look.glitter) {
    [
      [-2.4, -4.4],
      [1.2, -5.4],
      [4, -3.9],
      [-0.6, -3],
      [2.6, -2.8],
    ].forEach(([dx, dy], i) => {
      out += `<circle cx="${o(dx)}" cy="${y + dy}" r="${i % 2 ? 0.45 : 0.65}" fill="#FFFFFF"/>`;
    });
  }
  return out;
};

export const makeupIconXml = (slug: string) => {
  const look = MAKEUP_LOOKS[slug] ?? { lip: "#C88878" };
  let cheeks = "";
  if (look.bronzer) {
    cheeks += `<path d="${W_FACE}" fill="#B9733F" fill-opacity="${look.bronzer * 0.45}"/>`;
  }
  if (look.contour) {
    const c = look.contour * 0.55;
    cheeks += `<path d="M33.5 54 Q37.5 60.5 42.5 62" stroke="#9C6646" stroke-opacity="${c}" stroke-width="4.4" fill="none" stroke-linecap="round"/><path d="M66.5 54 Q62.5 60.5 57.5 62" stroke="#9C6646" stroke-opacity="${c}" stroke-width="4.4" fill="none" stroke-linecap="round"/>`;
  }
  if (look.blush) {
    const op = look.blushOpacity ?? 0.35;
    const r = look.blushRound ? `rx="4.2" ry="4.2"` : `rx="5.8" ry="3.8"`;
    cheeks += `<ellipse cx="38" cy="59" ${r} fill="${look.blush}" fill-opacity="${op}"/><ellipse cx="62" cy="59" ${r} fill="${look.blush}" fill-opacity="${op}"/>`;
    if (look.noseFlush) {
      cheeks += `<ellipse cx="50" cy="57.6" rx="3.4" ry="2.1" fill="${look.blush}" fill-opacity="${op}"/>`;
    }
  }
  if (look.freckles) {
    [
      [38, 57],
      [41, 59.4],
      [36, 60.6],
      [62, 57],
      [59, 59.4],
      [64, 60.6],
      [48.4, 56.4],
      [51.6, 56.4],
      [44, 56.2],
      [56, 56.2],
    ].forEach(([x, y]) => {
      cheeks += `<circle cx="${x}" cy="${y}" r="0.45" fill="#9C5B3E"/>`;
    });
  }
  if (look.glow) {
    const g = Math.min(look.glow, 1.3);
    cheeks += `<ellipse cx="38.6" cy="54.4" rx="3.2" ry="1.3" fill="#FFF6E4" fill-opacity="${(0.7 * g).toFixed(2)}"/><ellipse cx="61.4" cy="54.4" rx="3.2" ry="1.3" fill="#FFF6E4" fill-opacity="${(0.7 * g).toFixed(2)}"/><ellipse cx="50" cy="53.6" rx="0.9" ry="3.1" fill="#FFF6E4" fill-opacity="${(0.65 * g).toFixed(2)}"/><ellipse cx="50" cy="29" rx="4" ry="1.4" fill="#FFF6E4" fill-opacity="${(0.4 * g).toFixed(2)}"/>`;
  }
  const lipUpper =
    "M43 67.2 C45.2 64.9 47.9 64.5 50 65.8 C52.1 64.5 54.8 64.9 57 67.2 C54.4 67.9 45.6 67.9 43 67.2 Z";
  const lipLower =
    "M43 67.2 C45.6 67.9 54.4 67.9 57 67.2 C55.4 71.3 44.6 71.3 43 67.2 Z";
  const dark = look.lipDark ?? look.lip;
  let lips = `<defs><linearGradient id="lip" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${look.lip}"/><stop offset="1" stop-color="${dark}"/></linearGradient></defs>`;
  lips += `<path d="${lipUpper}" fill="${dark}"/><path d="${lipLower}" fill="url(#lip)"/>`;
  lips += `<path d="M43.6 67.3 Q50 68.2 56.4 67.3" stroke="#000000" stroke-opacity="0.18" stroke-width="0.5" fill="none"/>`;
  if (look.lipLiner) {
    lips += `<path d="M43 67.2 C45.2 64.9 47.9 64.5 50 65.8 C52.1 64.5 54.8 64.9 57 67.2 C55.4 71.3 44.6 71.3 43 67.2 Z" fill="none" stroke="${look.lipLiner}" stroke-width="0.85" stroke-linejoin="round"/>`;
  }
  if (look.gloss) {
    lips += `<ellipse cx="51.4" cy="69" rx="2.6" ry="0.75" fill="#FFFFFF" fill-opacity="0.8"/><ellipse cx="47.2" cy="68.8" rx="1" ry="0.45" fill="#FFFFFF" fill-opacity="0.6"/>`;
  } else if (!look.matte) {
    lips += `<ellipse cx="51" cy="69" rx="1.8" ry="0.5" fill="#FFFFFF" fill-opacity="0.35"/>`;
  }
  const bindi = look.bindi
    ? `<circle cx="50" cy="38" r="1.4" fill="${look.bindi}"/><circle cx="50.4" cy="37.6" r="0.4" fill="#FFFFFF" fill-opacity="0.6"/>`
    : "";
  return wrapClipPaths(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 7 80 80">
  <defs>${BG}${SKIN}${NECK}${HAIR_W}</defs>
  <rect x="0" y="0" width="100" height="100" fill="url(#bg)"/>
  <path d="M10 100 C12 88 27 83.5 40 82 L60 82 C73 83.5 88 88 90 100 Z" fill="#7A3E52"/>
  <path d="M41 82 C44 86.5 56 86.5 59 82" stroke="#8F5065" stroke-width="2.2" fill="none"/>
  <path d="M50 12 C29 12 23.5 29 24.5 49 C25 63 24 74 22 86 C30 89 36 86 40 82 L60 82 C64 86 70 89 78 86 C76 74 75 63 75.5 49 C76.5 29 71 12 50 12 Z" fill="url(#hairW)"/>
  <path d="M43 70 L43 83 Q50 87 57 83 L57 70 Z" fill="url(#neck)"/>
  <path d="${W_FACE}" fill="url(#skin)"/>
  ${cheeks}
  <path d="M30.8 46 C28.5 28.5 39 16.5 52 17 C62.5 17.5 71 26.5 70 43.5 C66.5 35 60.5 30 54.4 25.6 C49.4 32.2 39.4 37.4 30.8 46 Z" fill="url(#hairW)"/>
  <path d="M38 24 Q46 19 55 20.5" stroke="#8A604A" stroke-width="0.9" stroke-opacity="0.7" fill="none" stroke-linecap="round"/>
  ${bindi}
  ${eye(41.4, look)}
  ${eye(58.6, look)}
  <path d="M50 50.4 L48.4 57.4 Q50 58.7 51.6 57.4" stroke="#C08660" stroke-width="1.1" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  ${lips}
</svg>`);
};
