"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/features/auth/store";
import { KairoBrandIcon } from "@/components/kairo-brand-icon";
import { TextShimmer } from "@/components/ui/text-shimmer";
import { TextEffect } from "@/components/ui/text-effect";
import { motion } from "motion/react";

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

interface AuthGuardProps {
  children: React.ReactNode;
}

export function AuthGuard({ children }: AuthGuardProps) {
  const router = useRouter();
  const { status, isLoading } = useAuth();

  useEffect(() => {
    if (isLoading) return;

    if (status === "unauthenticated") {
      router.replace("/login");
    } else if (status === "onboarding-required") {
      router.replace("/onboarding");
    }
  }, [isLoading, status, router]);

  if (isLoading || status === "unauthenticated" || status === "onboarding-required") {
    const greeting = getTimeGreeting();
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-background px-6 text-center select-none">
        {/* Animated Logo */}
        <div className="relative flex items-center justify-center mb-5">
          <motion.div
            aria-hidden="true"
            animate={{ scale: [1, 1.12, 1], opacity: [0.35, 0.12, 0.35] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
            className="absolute size-18 rounded-3xl bg-primary/20 blur-md"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="relative"
          >
            <KairoBrandIcon size={56} className="rounded-2xl shadow-lg ring-1 ring-border/50" />
          </motion.div>
        </div>

        {/* ChatGPT-style Greeting */}
        <h1 className="text-lg font-semibold tracking-tight text-foreground">
          <TextEffect per="word" preset="fade-in-blur" as="span">
            {`${greeting}. Welcome to Kairo IDE.`}
          </TextEffect>
        </h1>

        {/* Informative summary about Kairo IDE while loading */}
        <p className="text-xs text-muted-foreground mt-2 max-w-sm leading-relaxed animate-in fade-in-0 slide-in-from-bottom-1 duration-240 delay-75 fill-mode-both">
          A fast, native desktop workspace powered by Monaco Editor, Rust-backed search, and an integrated terminal.
        </p>

        {/* Subtle loading status */}
        <div className="flex items-center gap-2 mt-5 px-3 py-1 rounded-full border border-border/60 bg-muted/30">
          <span className="size-1.5 rounded-full bg-primary animate-pulse" />
          <TextShimmer
            as="span"
            duration={1.8}
            className="text-[11px] font-mono [--base-color:var(--muted-foreground)] [--base-gradient-color:var(--foreground)] dark:[--base-color:var(--muted-foreground)] dark:[--base-gradient-color:var(--foreground)]"
          >
            Preparing your workspace...
          </TextShimmer>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

