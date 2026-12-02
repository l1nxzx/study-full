import { RotateCcw } from "lucide-react";
import { colorToCss, colorToHex, FIGURE_COLORS } from "@/lib/figure/colors";
import {
  clampArrowSize,
  clampTextSize,
  DEFAULT_ARROW_SIZE,
  DEFAULT_TEXT_SIZE,
  MAX_ARROW_SIZE,
  MAX_TEXT_SIZE,
  MIN_ARROW_SIZE,
  MIN_TEXT_SIZE,
  type FigureSpec,
} from "@/lib/figure/spec";
import { cn } from "@/lib/utils";

interface FigureStyleControlsProps {
  spec: Pick<FigureSpec, "textSize" | "arrowSize" | "textColor" | "arrowColor">;
  onChange: (patch: Partial<Pick<FigureSpec, "textSize" | "arrowSize" | "textColor" | "arrowColor">>) => void;
  /** Makes the controls' ids unique where more than one set is on the page. */
  idPrefix: string;
}

function SliderRow({
  id,
  label,
  value,
  display,
  min,
  max,
  step,
  isDefault,
  onChange,
  onReset,
}: {
  id: string;
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  isDefault: boolean;
  onChange: (value: number) => void;
  onReset: () => void;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <label htmlFor={id} className="text-[0.8125rem] font-medium text-fg-muted">
          {label}: <span className="tabular text-fg">{display}</span>
        </label>
        {!isDefault && (
          <button
            type="button"
            title="Back to the default"
            aria-label={`Reset ${label.toLowerCase()}`}
            onClick={onReset}
            className="flex size-6 items-center justify-center rounded-sm text-fg-faint transition-colors hover:bg-tint hover:text-fg"
          >
            <RotateCcw className="size-3.5" />
          </button>
        )}
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-6 w-full accent-[var(--color-accent-fill)]"
      />
    </div>
  );
}

function ColorRow({ label, value, onChange }: { label: string; value: string | null; onChange: (color: string | null) => void }) {
  const custom = value !== null && !FIGURE_COLORS.some((c) => c.name === value);
  return (
    <div>
      <p className="mb-1 text-[0.8125rem] font-medium text-fg-muted">{label}</p>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          role="radio"
          aria-checked={value === null}
          title="Default"
          aria-label={`${label}: default`}
          onClick={() => onChange(null)}
          className={cn(
            "flex size-6 items-center justify-center rounded-full border text-[0.6875rem] font-medium text-fg-muted transition-colors hover:text-fg",
            value === null ? "border-accent-fill ring-2 ring-accent-fill/40" : "border-rule-strong"
          )}
        >
          Aa
        </button>
        {FIGURE_COLORS.map((color) => (
          <button
            key={color.name}
            type="button"
            role="radio"
            aria-checked={value === color.name}
            title={color.label}
            aria-label={`${label}: ${color.label}`}
            onClick={() => onChange(color.name)}
            style={{ backgroundColor: color.css }}
            className={cn(
              "size-6 rounded-full border transition-shadow",
              value === color.name ? "border-canvas ring-2 ring-accent-fill" : "border-rule-strong"
            )}
          />
        ))}
        <label
          title="Any colour"
          className={cn(
            "relative size-6 cursor-pointer overflow-hidden rounded-full border transition-shadow",
            custom ? "border-canvas ring-2 ring-accent-fill" : "border-rule-strong"
          )}
          style={{ background: custom ? colorToCss(value) : "conic-gradient(#e66, #ec6, #6c6, #6cc, #66e, #c6c, #e66)" }}
        >
          <input
            type="color"
            aria-label={`${label}: pick a colour`}
            value={colorToHex(value)}
            onChange={(e) => onChange(e.target.value.toLowerCase())}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </label>
      </div>
    </div>
  );
}

// The size and colour of a figure's label text and arrows, each set on its own. Used in the
// editor's dialog and in the small panel that opens from a figure's own toolbar.
export function FigureStyleControls({ spec, onChange, idPrefix }: FigureStyleControlsProps) {
  const textSize = spec.textSize ?? DEFAULT_TEXT_SIZE;
  const arrowSize = spec.arrowSize ?? DEFAULT_ARROW_SIZE;
  return (
    <div className="space-y-3.5">
      <SliderRow
        id={`${idPrefix}-text-size`}
        label="Label text size"
        value={textSize}
        display={`${textSize} px`}
        min={MIN_TEXT_SIZE}
        max={MAX_TEXT_SIZE}
        step={0.5}
        isDefault={spec.textSize === null}
        onChange={(v) => onChange({ textSize: clampTextSize(v) })}
        onReset={() => onChange({ textSize: null })}
      />
      <ColorRow label="Label text colour" value={spec.textColor} onChange={(textColor) => onChange({ textColor })} />
      <SliderRow
        id={`${idPrefix}-arrow-size`}
        label="Arrow thickness"
        value={arrowSize}
        display={`${arrowSize} px`}
        min={MIN_ARROW_SIZE}
        max={MAX_ARROW_SIZE}
        step={0.1}
        isDefault={spec.arrowSize === null}
        onChange={(v) => onChange({ arrowSize: clampArrowSize(v) })}
        onReset={() => onChange({ arrowSize: null })}
      />
      <ColorRow label="Arrow colour" value={spec.arrowColor} onChange={(arrowColor) => onChange({ arrowColor })} />
    </div>
  );
}
