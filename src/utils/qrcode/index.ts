/**
 * QR code matrix for a text (QA Fix 12, profile QR). The encoder in
 * ./vendor is Kazuhiko Arase's "QRCode for JavaScript" (MIT license, see
 * the header of vendor/index.js), copied from the qrcode-terminal package so
 * the app needs no new dependency and ships by OTA. Drawn with
 * react-native-svg by src/components/ProfileQrCode.tsx.
 */

type QrInstance = {
  addData: (data: string) => void;
  make: () => void;
  getModuleCount: () => number;
  isDark: (row: number, col: number) => boolean;
};
type QrConstructor = new (typeNumber: number, level: number) => QrInstance;

// eslint-disable-next-line @typescript-eslint/no-require-imports
const QRCode = require("./vendor/index") as QrConstructor;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const LEVELS = require("./vendor/QRErrorCorrectLevel") as {
  L: number;
  M: number;
  Q: number;
  H: number;
};

export type QrLevel = "L" | "M" | "Q" | "H";

/** The encoder writes one byte per char: turn the text into UTF-8 bytes. */
function toUtf8Binary(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
  return out;
}

/**
 * Dark/light cells, row by row (true = dark). Level M (15% recovery) by
 * default: enough for a printed card, still a small grid for a URL.
 * Throws when the text is too long for any QR version.
 */
export function qrMatrix(text: string, level: QrLevel = "M"): boolean[][] {
  const qr = new QRCode(-1, LEVELS[level]);
  qr.addData(toUtf8Binary(text));
  qr.make();
  const count = qr.getModuleCount();
  const rows: boolean[][] = [];
  for (let r = 0; r < count; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < count; c += 1) row.push(qr.isDark(r, c));
    rows.push(row);
  }
  return rows;
}
