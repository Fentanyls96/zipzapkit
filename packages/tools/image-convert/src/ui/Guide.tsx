/** Copy comes from the tool catalog; ** marks the counted result. */
export function Guide({ui,action,done}:{ui:Record<string,string>;action:string;done:boolean}) {
  return <div className="step-guide"><h2 className="step-question">{ui[`${done?'done':'question'}.${action}`]}</h2>{!done&&<p className="step-help">{ui[`help.${action}`]}</p>}</div>;
}
export function Outcome({text}:{text:string}) {
  return <p className="step-outcome">{text.split('**').map((part,index)=>index%2?<strong key={index}>{part}</strong>:part)}</p>;
}
