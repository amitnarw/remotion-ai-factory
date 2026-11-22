/**
 * The style sheet screen (?tab=styles): the lemo method's 96 usable looks,
 * browsable before the method itself ships. Reachable from the lemo card in
 * the format step, and linkable on its own.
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
        description="Every usable look in the lemo library, shelved by medium. Open a tile to see it on a sample beat. The method that draws with these styles is still being built, so this screen only previews them."
      >
        <Button variant="soft" onClick={() => navigate({ tab: "create", step: "idea" })}>
          Start a video
        </Button>
      </PageHeader>
      <LemoStyleSheet />
    </>
  );
}
