import { resolveContent } from '@repo/core';
import ToolIsland from './ToolIsland';
import { messages as m } from '../messages/en';
import { toolCatalog } from '../catalog';
import { processingRows } from '../discovery';
export function manifestFor(id: string) {
  const manifest = toolCatalog.find(entry => entry.manifest.id === id)?.manifest;
  if (!manifest) throw new Error(`Unknown tool: ${id}`);
  return manifest;
}
export default function HomeWorkspace({manifest, initialInputs = [], initialSource = 'drop', presetParams = {}, initialSelection, onBack}: Parameters<typeof ToolIsland>[0] & {onBack?: () => void}) {
  const content=resolveContent(manifest,'en');
  return <div className="home-workspace" data-testid="home-workspace"><button className="text-button" onClick={onBack}>{m.homeBack}</button><section className="hero"><h1>{content.h1}</h1><p className="tagline">{content.tagline}</p></section><ToolIsland manifest={manifest} initialInputs={initialInputs} initialSource={initialSource} presetParams={presetParams} initialSelection={initialSelection} /><section className="below-section"><h2>{m.steps}</h2><ol className="steps">{content.steps.map(step=><li key={step}>{step}</li>)}</ol></section><section className="below-section faq"><h2>{m.faq}</h2>{content.faq.map(item=><details key={item.q}><summary>{item.q}</summary><p>{item.a}</p></details>)}</section><section className="below-section details"><h2>{m.details}</h2><p className="answer" data-answer>{content.answer}</p><div className="table-wrap"><table className="processing-table"><tbody>{processingRows(manifest).map(row=><tr key={row.label}><th scope="row">{row.label}</th><td>{row.local}</td><td>{row.remote}</td></tr>)}</tbody></table></div></section></div>;
}
