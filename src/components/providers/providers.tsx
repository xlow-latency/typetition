"use client";

import type { ReactNode } from "react";
import { ThemeProvider } from "next-themes";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { AuthProvider } from "./auth-provider";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <AuthProvider>
        {children}
        <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex justify-end md:bottom-6 md:right-6">
          <div className="pointer-events-auto">
            <ThemeToggle />
          </div>
        </div>
      </AuthProvider>
    </ThemeProvider>
  );
}
