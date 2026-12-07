import localFont from "next/font/local";
import Tutor from "@tutor/ui-web/Tutor.tsx";

// Archloom fonts (SIL Open Font License 1.1, texts in app/fonts): Excalifont for hand-drawn words, Plus Jakarta Sans for the rest
const hand = localFont({ src: "./fonts/Excalifont-Latin.woff2", weight: "400", display: "swap" });
const sans = localFont({ src: "./fonts/PlusJakartaSans-wght.ttf", weight: "200 800", display: "swap" });
// Instrument Serif (OFL): the Serif font, and its italic for editorial words (Spotlight subtitles)
const serif = localFont({ src: "./fonts/InstrumentSerif-Regular.ttf", weight: "400", display: "swap" });
const italic = localFont({ src: "./fonts/InstrumentSerif-Italic.ttf", weight: "400", style: "italic", display: "swap" });

export default function Page() {
  return <Tutor fonts={{ hand: hand.style.fontFamily, sans: sans.style.fontFamily, serif: serif.style.fontFamily, italic: italic.style.fontFamily }} />;
}
