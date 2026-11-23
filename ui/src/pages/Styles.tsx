/**
 * The style sheet screen (?tab=styles): the lemo method's 96 usable looks.
 * Reachable from the lemo card in the format step, and linkable on its own.
 */
import { Palette } from "lucide-react";
import { PageHeader } from "../components/shared";
import { Button } from "../components/ui/button";
import { LemoStyleSheet } from "../components/LemoStyleSheet";
import { navigate } from "../lib/navigation";

export default function Styles() {
  return (
    <>
      <PageHeader
        title="The 96 styles"
        icon={<Palette />}
        description="Every usable look in the lemo library, shelved by medium. Open a tile to see it on a sample beat. Lemo picks one of these per part of the story."
      >
        <Button variant="soft" onClick={() => navigate({ tab: "create", step: "idea" })}>
          Start a video
        </Button>
      </PageHeader>
      <LemoStyleSheet />
    </>
  );
}
