"use client";

import { useActionState } from "react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { signIn, type LoginState } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});
  return (
    <form action={action} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Input label="E-mailadres" name="email" type="email" autoComplete="email" required />
      <Input
        label="Wachtwoord"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        error={state.error}
      />
      <Button type="submit" loading={pending}>
        Inloggen
      </Button>
    </form>
  );
}
