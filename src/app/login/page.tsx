import { FileText, KanbanSquare, Send } from "lucide-react";
import { getCompany } from "@/lib/company";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { LoginForm } from "./login-form";
import styles from "./login.module.css";

const points = [
  {
    icon: FileText,
    title: "Offertes opbouwen",
    text: "Kies componenten uit de inventaris en de prijs rekent mee.",
  },
  {
    icon: Send,
    title: "Versturen met één klik",
    text: "De klant krijgt een e-mail met een link en antwoordt online.",
  },
  {
    icon: KanbanSquare,
    title: "Opvolgen in de pipeline",
    text: "Zie per aanvraag waar ze staat, van eerste contact tot goedkeuring.",
  },
];

export default async function LoginPage() {
  const company = await getCompany();
  const logo = { name: company.name, logoUrl: company.logo_url, accent: company.accent_color };
  return (
    <main className={styles.page}>
      <aside className={styles.brand}>
        <Logo size={40} {...logo} />

        <div className={styles.pitch}>
          <h2 className={styles.headline}>Van aanvraag tot goedgekeurde offerte, op één plek.</h2>
          <ul className={styles.points}>
            {points.map(({ icon: Icon, title, text }) => (
              <li key={title}>
                <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
                <div>
                  <div className={styles.pointTitle}>{title}</div>
                  <div className={styles.pointText}>{text}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className={styles.brandFoot}>{company.name} · Beheeromgeving</p>
      </aside>

      <section className={styles.formSide}>
        <div className={styles.theme}>
          <ThemeToggle />
        </div>

        <div className={styles.formWrap}>
          <div className={styles.mobileLogo}>
            <Logo size={36} {...logo} />
          </div>
          <header>
            <h1 className={styles.title}>Inloggen</h1>
            <p className={styles.text}>Log in om offertes en aanvragen te beheren.</p>
          </header>
          <LoginForm />
          <p className={styles.help}>Geen toegang? Vraag een account aan bij de beheerder.</p>
        </div>
      </section>
    </main>
  );
}
