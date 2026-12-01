"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, FileQuestion, Home } from "lucide-react";

import { Button } from "@/components/ui/button";

export default function NotFound() {
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle,var(--color-border)_1px,transparent_1px)] bg-size-[24px_24px] p-4">
      <div className="flex w-full max-w-md flex-col items-center gap-6 rounded-xl border border-dashed bg-card p-10 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <FileQuestion className="size-6" />
        </div>

        <div className="space-y-1">
          <p className="text-5xl font-semibold tabular-nums tracking-tight">
            404
          </p>
          <p className="text-sm font-medium">Page not found</p>
          <p className="text-sm text-muted-foreground">
            This page doesn&apos;t exist or has moved. Check the address, or go
            back to where you were.
          </p>
        </div>

        <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
          <Button
            variant="outline"
            size="sm"
            className="cursor-pointer"
            onClick={() => router.back()}
          >
            <ArrowLeft className="size-4" />
            Go back
          </Button>
          <Button
            size="sm"
            className="cursor-pointer"
            render={<Link href="/" />}
            nativeButton={false}
          >
            <Home className="size-4" />
            Go to dashboard
          </Button>
        </div>
      </div>
    </div>
  );
}
