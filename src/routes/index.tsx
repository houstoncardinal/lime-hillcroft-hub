import { createFileRoute } from "@tanstack/react-router";

import { homeHead } from "@/components/pages/heads";
import { HomePage } from "@/components/pages/home-page";

export const Route = createFileRoute("/")({
  head: () => homeHead("en"),
  component: Home,
});

function Home() {
  return <HomePage lang="en" />;
}
