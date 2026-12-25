import type { Metadata } from "next";
import { Saved } from "@/components/Saved";
import { dict, type Lang } from "@/lib/i18n";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: dict[(await params).lang as Lang].nav.saved };
}

export default function Page() {
  return <Saved />;
}
