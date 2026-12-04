"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/arc/button/button";

export function PrintButton() {
  return (
    <Button onClick={() => window.print()}>
      <Printer size={16} strokeWidth={1.75} aria-hidden="true" /> Opslaan als PDF
    </Button>
  );
}
