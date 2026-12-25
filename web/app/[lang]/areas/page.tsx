import type { Metadata } from "next";
import { Areas } from "@/components/Areas";
import { dict, type Lang } from "@/lib/i18n";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: dict[(await params).lang as Lang].nav.areas };
}

export default function Page() {
  return <Areas />;
}
