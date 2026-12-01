import { useEffect, useState, type InputHTMLAttributes } from 'react';

interface BrazilianDateInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'min'> {
  value: string;
  onChange: (value: string) => void;
  min?: string;
}

function isoToBR(value: string): string {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

function brToISO(value: string): string | null {
  const match = /^([0-9]{2})\/([0-9]{2})\/([0-9]{4})$/.exec(value);
  if (!match) return null;

  const [, day, month, year] = match;
  const date = new Date(`${year}-${month}-${day}T12:00:00`);
  if (
    date.getFullYear() !== Number(year)
    || date.getMonth() + 1 !== Number(month)
    || date.getDate() !== Number(day)
  ) return null;

  return `${year}-${month}-${day}`;
}

export function BrazilianDateInput({ value, onChange, min, className, ...props }: BrazilianDateInputProps) {
  const [displayValue, setDisplayValue] = useState(() => isoToBR(value));

  useEffect(() => {
    setDisplayValue(isoToBR(value));
  }, [value]);

  const updateDisplayValue = (rawValue: string) => {
    const digits = rawValue.replace(/\D/g, '').slice(0, 8);
    let masked = digits;
    if (digits.length > 4) masked = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
    else if (digits.length > 2) masked = `${digits.slice(0, 2)}/${digits.slice(2)}`;

    setDisplayValue(masked);
    const isoValue = brToISO(masked);
    if (isoValue) onChange(isoValue);
  };

  return (
    <input
      {...props}
      type="text"
      inputMode="numeric"
      placeholder="dd/mm/aaaa"
      value={displayValue}
      onChange={(event) => updateDisplayValue(event.target.value)}
      className={className}
    />
  );
}
