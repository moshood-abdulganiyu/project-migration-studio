import type { ReactNode } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="p2-field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function Choice({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="p2-field">
      <span>{label}</span>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((v) => (
            <SelectItem value={v} key={v}>
              {v}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
export function Message({ error }: { error: unknown }) {
  return error ? (
    <p className="p2-error" role="alert">
      {error instanceof Error ? error.message : String(error)}
    </p>
  ) : null;
}
