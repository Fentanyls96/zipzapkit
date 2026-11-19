import { useId } from 'react';

export default function CsvTextOptions({ label, ui, keepText, disabled, onChange }: {
  label: string;
  ui: Record<string, string>;
  keepText: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}) {
  const id = useId();
  return <fieldset className="tool-options" disabled={disabled}>
    <legend>{label}</legend>
    {[false, true].map(value => {
      const labelId = `${id}-${value}-label`;
      const helpId = `${id}-${value}-help`;
      return <label className="tool-option" key={String(value)}>
        <input type="radio" name={id} value={String(value)} checked={keepText === value}
          aria-labelledby={labelId} aria-describedby={helpId} onChange={() => onChange(value)}/>
        <span>
          <strong id={labelId}>{ui[`optionLabel.keepText.${value}`]}</strong>
          <span id={helpId}>{ui[`optionHelp.keepText.${value}`]}</span>
        </span>
      </label>;
    })}
  </fieldset>;
}
