import type { Metadata } from "next";
import { ToLanguage } from "@/components/ToLanguage";

export const metadata: Metadata = { title: "Housing Radar València" };

/** A static host cannot read Accept-Language, so the browser picks. */
export default function Page() {
  return (
    <main>
      <ToLanguage />
      <p><a href="es/">Español</a> · <a href="en/">English</a></p>
    </main>
  );
}
