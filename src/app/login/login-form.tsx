"use client";

import { useActionState } from "react";
import { Alert } from "@/components/arc/alert/alert";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { PasswordField } from "@/components/arc/password-field/password-field";
import { signIn, type LoginState } from "./actions";
import styles from "./login.module.css";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});
  return (
    <form action={action} className={styles.form}>
      <Input label="E-mailadres" name="email" type="email" autoComplete="email" required />
      <PasswordField
        label="Wachtwoord"
        name="password"
        autoComplete="current-password"
        required
        aria-invalid={state.error ? true : undefined}
        messages={{ showPassword: "Toon wachtwoord", hidePassword: "Verberg wachtwoord" }}
      />
      {state.error && (
        <Alert tone="danger" title="Inloggen is niet gelukt">
          {state.error}
        </Alert>
      )}
      <Button type="submit" size="lg" loading={pending} style={{ width: "100%" }}>
        Inloggen
      </Button>
    </form>
  );
}
