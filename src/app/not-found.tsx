import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col items-start gap-4 px-6 py-14">
      <h1 className="text-2xl font-semibold">This level does not exist</h1>
      <Button asChild>
        <Link href="/">See all levels</Link>
      </Button>
    </div>
  );
}
