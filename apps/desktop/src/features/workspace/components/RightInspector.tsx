import { DockColumn } from "./DockColumn";
import { usePanelCardRegistry } from "./PanelCards";

export function RightInspector(): React.JSX.Element {
  const registry = usePanelCardRegistry();
  return <DockColumn zone="right" registry={registry} />;
}
