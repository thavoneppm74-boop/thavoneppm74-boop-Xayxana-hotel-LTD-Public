import { useEffect, useRef, useState } from 'react';

interface FormattedNumberInputProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  allowDecimal?: boolean;
  allowEmpty?: boolean;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

function formatWithCommas(raw: string, allowDecimal: boolean): string {
  if (!raw) return '';
  if (allowDecimal && raw.includes('.')) {
    const [intPart, decPart] = raw.split('.');
    const intNum = intPart ? Number(intPart) : 0;
    const formattedInt = intPart ? new Intl.NumberFormat('en-US').format(intNum) : '0';
    return `${formattedInt}.${decPart}`;
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) return '';
  return new Intl.NumberFormat('en-US').format(num);
}

function sanitizeNumericString(input: string, allowDecimal: boolean): string {
  const cleaned = input.replace(allowDecimal ? /[^0-9.]/g : /[^0-9]/g, '');
  if (!allowDecimal) {
    return cleaned.replace(/^0+(?=\d)/, '');
  }
  const firstDot = cleaned.indexOf('.');
  if (firstDot === -1) {
    return cleaned.replace(/^0+(?=\d)/, '');
  }
  const intPart = cleaned.slice(0, firstDot).replace(/^0+(?=\d)/, '') || '0';
  const decPart = cleaned.slice(firstDot + 1).replace(/\./g, '').slice(0, 2);
  return `${intPart}.${decPart}`;
}

export function FormattedNumberInput({
  value,
  onChange,
  min = 0,
  max,
  allowDecimal = false,
  allowEmpty = false,
  required = false,
  disabled = false,
  placeholder = '0',
  className = '',
}: FormattedNumberInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const [display, setDisplay] = useState<string>(() =>
    value === 0 && allowEmpty ? '' : formatWithCommas(String(value || 0), allowDecimal)
  );

  useEffect(() => {
    if (!focused) {
      setDisplay(
        value === 0 && allowEmpty ? '' : formatWithCommas(String(Number.isFinite(value) ? value : 0), allowDecimal)
      );
    }
  }, [value, focused, allowDecimal, allowEmpty]);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const rawVal = e.target.value;
    const caret = e.target.selectionStart ?? rawVal.length;
    const digitsBeforeCaret = rawVal.slice(0, caret).replace(allowDecimal ? /[^0-9.]/g : /[^0-9]/g, '').length;

    const clean = sanitizeNumericString(rawVal, allowDecimal);
    if (!clean) {
      setDisplay('');
      onChange(0);
      return;
    }

    let parsed = Number(clean);
    if (!Number.isFinite(parsed)) parsed = 0;
    if (max !== undefined && parsed > max) {
      parsed = max;
      const clampedDisplay = formatWithCommas(String(parsed), allowDecimal);
      setDisplay(clampedDisplay);
      onChange(parsed);
      return;
    }

    const formatted = formatWithCommas(clean, allowDecimal);
    setDisplay(formatted);
    onChange(parsed);

    window.requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      let count = 0;
      let nextPos = formatted.length;
      for (let i = 0; i < formatted.length; i++) {
        const ch = formatted[i];
        if ((ch >= '0' && ch <= '9') || (allowDecimal && ch === '.')) {
          count++;
        }
        if (count >= digitsBeforeCaret) {
          nextPos = i + 1;
          break;
        }
      }
      if (digitsBeforeCaret === 0) nextPos = 0;
      el.setSelectionRange(nextPos, nextPos);
    });
  }

  function handleBlur() {
    setFocused(false);
    let finalVal = Number.isFinite(value) ? value : 0;
    if (min !== undefined && finalVal < min) {
      finalVal = min;
      onChange(finalVal);
    }
    if (max !== undefined && finalVal > max) {
      finalVal = max;
      onChange(finalVal);
    }
    setDisplay(finalVal === 0 && allowEmpty ? '' : formatWithCommas(String(finalVal), allowDecimal));
  }

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      required={required}
      disabled={disabled}
      value={display}
      onFocus={() => setFocused(true)}
      onBlur={handleBlur}
      onChange={handleChange}
      placeholder={placeholder}
      className={className}
    />
  );
}
