import {localizeTools} from '../client-catalog';
import { resolveContent } from '@repo/core';
import ToolIsland from './ToolIsland';
import { useCopy } from '../locale-copy';
import { toolCatalog } from '../catalog-base';
import { processingRows } from '../discovery';
export async function manifestFor(id: string, locale: import('@repo/core/contract').Locale = 'en') {
  const manifest = toolCatalog.find(entry => entry.manifest.id === id)?.manifest;
  if (!manifest) throw new Error(`Unknown tool: ${id}`);
  return (await localizeTools([manifest],locale))[0]!;
}
export default function HomeWorkspace({manifest, initialInputs = [], initialSource = 'drop', presetParams = {}, initialSelection, onBack}: Parameters<typeof ToolIsland>[0] & {onBack?: () => void}) {
  const {messages:m, locale, discovery:d} = useCopy();
  const content=resolveContent(manifest,locale);
  return <div className="home-workspace" data-testid="home-workspace"><button className="text-button" onClick={onBack}>{m.homeBack}</button><section className="hero"><h1>{content.h1}</h1><p className="tagline">{content.tagline}</p></section><ToolIsland locale={locale} manifest={manifest} initialInputs={initialInputs} initialSource={initialSource} presetParams={presetParams} initialSelection={initialSelection} /><section className="below-section"><h2>{m.steps}</h2><ol className="steps">{content.steps.map(step=><li key={step}>{step}</li>)}</ol></section><section className="below-section faq"><h2>{m.faq}</h2>{content.faq.map(item=><details key={item.q}><summary>{item.q}</summary><p>{item.a}</p></details>)}</section><section className="below-section details"><h2>{m.details}</h2><p className="answer" data-answer>{content.answer}</p><div className="table-wrap"><table className="processing-table"><tbody>{processingRows(manifest,locale,d).map(row=><tr key={row.label}><th scope="row">{row.label}</th><td>{row.local}</td><td>{row.remote}</td></tr>)}</tbody></table></div></section></div>;
}
