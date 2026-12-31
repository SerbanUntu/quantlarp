import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LevelScreen } from "@/components/trading/level-screen";
import { findLevel, LEVELS } from "@/levels";

interface Props {
  params: Promise<{ number: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return LEVELS.map(({ number }) => ({ number: String(number) }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const level = findLevel(Number((await params).number));
  return { title: level?.title ?? "Unknown level" };
}

export default async function LevelPage({ params }: Props) {
  const number = Number((await params).number);
  if (!findLevel(number)) notFound();
  return <LevelScreen number={number} />;
}
