import "maplibre-gl/dist/maplibre-gl.css";
import "../globals.css";
import type { Metadata, Viewport } from "next";
import { fontClasses } from "../fonts";
import { Shell } from "@/components/Shell";
import { dict, LANGS, type Lang } from "@/lib/i18n";

export const dynamicParams = false;
export const generateStaticParams = () => LANGS.map((lang) => ({ lang }));

export const viewport: Viewport = { themeColor: "#274C56" };

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = dict[(await params).lang as Lang];
  return {
    title: { default: `${t.title}: ${t.tagline}`, template: `%s · ${t.title}` },
    description: t.tagline,
    openGraph: { title: t.title, description: t.tagline, type: "website" },
  };
}

export default async function LangLayout({ params, children }: Props & { children: React.ReactNode }) {
  const lang = (await params).lang as Lang;
  return (
    <html lang={lang} className={fontClasses}>
      <body>
        <Shell lang={lang}>{children}</Shell>
      </body>
    </html>
  );
}
