import { Suspense } from "react";
import { HomeContent } from "@/components/home/home-content";

export default function Home() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-zinc-50 font-sans dark:bg-black">
      <Suspense
        fallback={
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-16">
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Loading…
            </p>
          </div>
        }
      >
        <HomeContent />
      </Suspense>
    </div>
  );
}
