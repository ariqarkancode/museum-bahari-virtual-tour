import Link from "next/link";
import { buttonClassName } from "@/components/ui/Button";
import { WelcomeIntro } from "@/components/ui/WelcomeIntro";

export default function WelcomePage() {
  return (
    <main className="relative flex flex-1 overflow-hidden">
      <WelcomeIntro
        cta={
          <Link href="/virtual-tour" className={buttonClassName("primary", "w-full")}>
            Masuk
          </Link>
        }
      />
    </main>
  );
}
