import { useState } from "react";
import { X } from "lucide-react";

interface TagsInputProps {
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  suggestions?: string[];
  max?: number;
  id?: string;
}

export function TagsInput({ value, onChange, placeholder = "Type and press Enter", suggestions = [], max = 60, id }: TagsInputProps) {
  const [draft, setDraft] = useState("");
  const selectedLower = new Set(value.map((v) => v.toLowerCase()));

  function add(raw: string) {
    const parts = raw
      .split(/[,\n;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parts.length) return;
    const next = [...value];
    const seen = new Set(selectedLower);
    for (const p of parts) {
      const key = p.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      next.push(p.slice(0, 60));
      if (next.length >= max) break;
    }
    onChange(next);
    setDraft("");
  }

  function remove(tag: string) {
    onChange(value.filter((v) => v !== tag));
  }

  const unusedSuggestions = suggestions.filter((s) => !selectedLower.has(s.toLowerCase()) && !draft.trim()).slice(0, 10);

  return (
    <div className="tags-field">
      <div className="tags-input" onClick={() => document.getElementById(id || "")?.focus()}>
        {value.map((tag) => (
          <span className="tag-chip" key={tag}>
            {tag}
            <button
              type="button"
              aria-label={`Remove ${tag}`}
              onClick={(e) => {
                e.stopPropagation();
                remove(tag);
              }}
            >
              <X size={12} />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && !draft && value.length) {
              remove(value[value.length - 1]);
            }
          }}
          onBlur={() => {
            if (draft.trim()) add(draft);
          }}
          placeholder={value.length ? "" : placeholder}
          autoComplete="off"
        />
      </div>
      {unusedSuggestions.length > 0 && (
        <div className="tags-suggest">
          {unusedSuggestions.map((s) => (
            <button type="button" key={s} className="suggest-chip" onClick={() => add(s)}>
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
