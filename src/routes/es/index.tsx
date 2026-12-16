import { createFileRoute } from "@tanstack/react-router";

import { homeHead } from "@/components/pages/heads";
import { HomePage } from "@/components/pages/home-page";

export const Route = createFileRoute("/es/")({
  head: () => homeHead("es"),
  component: Home,
});

function Home() {
  return <HomePage lang="es" />;
}
