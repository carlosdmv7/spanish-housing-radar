import { Archivo, IBM_Plex_Mono, Public_Sans } from "next/font/google";

const display = Archivo({ subsets: ["latin"], variable: "--font-display", weight: ["600", "700"] });
const body = Public_Sans({ subsets: ["latin"], variable: "--font-body", weight: ["400", "500", "600"] });
const mono = IBM_Plex_Mono({ subsets: ["latin"], variable: "--font-mono", weight: ["400", "500"] });

export const fontClasses = `${display.variable} ${body.variable} ${mono.variable}`;
