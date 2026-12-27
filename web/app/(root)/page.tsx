import type { Metadata } from "next";
import { ToLanguage } from "@/components/ToLanguage";

export const metadata: Metadata = { title: "Housing Radar València" };

/** Opens in English; Spanish is one tap away in the header. */
export default function Page() {
  return (
    <main>
      <ToLanguage />
      <p><a href="en/">English</a> · <a href="es/">Español</a></p>
    </main>
  );
}
