import ToolIsland from '../../apps/web/src/components/ToolIsland';
import { registry } from '../../apps/web/src/registry';

/** The shell tests inject their mocked workers and routing catalog together. */
export default function TestToolIsland(props: Parameters<typeof ToolIsland>[0]) {
  return <ToolIsland {...props} registrations={registry} />;
}
