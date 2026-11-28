/** Copy comes from the tool catalog; ** marks the counted result. */
export function Guide({ui,action,done,ask=action,values={}}:{ui:Record<string,string>;action:string;done:boolean;ask?:string;values?:Record<string,string>}) {
  const fill=(text='')=>Object.entries(values).reduce((line,[key,value])=>line.replace(`{${key}}`,value),text);
  return <div className="step-guide"><h2 className="step-question">{done?ui[`done.${action}`]:fill(ui[`question.${ask}`])}</h2>{!done&&<p className="step-help">{fill(ui[`help.${ask}`])}</p>}</div>;
}
export function Outcome({text}:{text:string}) {
  return <p className="step-outcome">{text.split('**').map((part,index)=>index%2?<strong key={index}>{part}</strong>:part)}</p>;
}
