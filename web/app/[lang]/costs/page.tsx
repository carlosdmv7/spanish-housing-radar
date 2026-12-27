import type { Metadata } from "next";
import { Suspense } from "react";
import { Calculator } from "@/components/Calculator";
import { dict, type Lang } from "@/lib/i18n";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: dict[(await params).lang as Lang].costs.title };
}

/** The price is in the address, which a page built ahead of time cannot know. */
export default function Page() {
  return <Suspense><Calculator /></Suspense>;
}
