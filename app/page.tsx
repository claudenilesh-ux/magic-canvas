import localFont from "next/font/local";
import Tutor from "../src/web/Tutor";

// Archloom fonts (SIL Open Font License 1.1, texts in app/fonts): Excalifont for hand-drawn words, Plus Jakarta Sans for the rest
const hand = localFont({ src: "./fonts/Excalifont-Latin.woff2", weight: "400", display: "swap" });
const sans = localFont({ src: "./fonts/PlusJakartaSans-wght.ttf", weight: "200 800", display: "swap" });

export default function Page() {
  return <Tutor fonts={{ hand: hand.style.fontFamily, sans: sans.style.fontFamily }} />;
}
