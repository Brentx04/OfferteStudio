import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: 24,
      }}
    >
      <div style={{ position: "absolute", top: 20, right: 20 }}>
        <ThemeToggle />
      </div>
      <div
        style={{
          width: "100%",
          maxWidth: 380,
          display: "flex",
          flexDirection: "column",
          gap: 28,
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: 16,
          padding: 32,
        }}
      >
        <Logo />
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 500 }}>Inloggen</h1>
          <p style={{ color: "var(--text-secondary)", marginTop: 4 }}>
            Beheer van offertes en aanvragen.
          </p>
        </div>
        <LoginForm />
      </div>
    </main>
  );
}
