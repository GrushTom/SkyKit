import { DockColumn } from "./DockColumn";
import { usePanelCardRegistry } from "./PanelCards";

export function LeftPanel(): React.JSX.Element {
  const registry = usePanelCardRegistry();
  return <DockColumn zone="left" registry={registry} />;
}
