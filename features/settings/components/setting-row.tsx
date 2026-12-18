"use client";

import React from "react";
import { SettingDefinition } from "../types";
import { useSettings } from "../store";
import { RotateCcw, Check } from "lucide-react";
import { THEME_LIST } from "@/features/theme";
import { cn } from "@/lib/utils";

interface SettingRowProps {
  definition: SettingDefinition;
}

function NumberSettingInput({
  definition,
  value,
  onCommit,
}: {
  definition: SettingDefinition;
  value: unknown;
  onCommit: (val: number) => void;
}) {
  const currentNum = Number(value ?? definition.defaultValue);
  const [prevNum, setPrevNum] = React.useState(currentNum);
  const [localText, setLocalText] = React.useState<string>(String(currentNum));

  // Sync with external value changes (e.g. reset to default or scope change)
  if (prevNum !== currentNum) {
    setPrevNum(currentNum);
    setLocalText(String(currentNum));
  }

  const commitValue = () => {
    let parsed = Number(localText.trim());
    if (isNaN(parsed) || localText.trim() === "") {
      parsed = Number(definition.defaultValue);
    }
    if (definition.min !== undefined && parsed < definition.min) {
      parsed = definition.min;
    }
    if (definition.max !== undefined && parsed > definition.max) {
      parsed = definition.max;
    }
    setLocalText(String(parsed));
    onCommit(parsed);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setLocalText(raw);
    const parsed = Number(raw.trim());
    // Live commit only if parsed is a complete valid number within bounds
    if (
      !isNaN(parsed) &&
      raw.trim() !== "" &&
      (definition.min === undefined || parsed >= definition.min) &&
      (definition.max === undefined || parsed <= definition.max)
    ) {
      onCommit(parsed);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      commitValue();
      (e.target as HTMLInputElement).blur();
    }
  };

  return (
    <div className="flex items-center gap-2 max-w-[180px]">
      <input
        type="number"
        min={definition.min}
        max={definition.max}
        step={definition.step || 1}
        value={localText}
        onChange={handleChange}
        onBlur={commitValue}
        onKeyDown={handleKeyDown}
        className="h-8.5 w-full rounded-xl border border-border/70 bg-background/80 px-3 py-1 text-xs text-foreground font-mono focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-2xs transition-all"
      />
      {definition.min !== undefined && definition.max !== undefined && (
        <span className="text-[10px] text-muted-foreground font-mono shrink-0">
          ({definition.min}–{definition.max})
        </span>
      )}
    </div>
  );
}

export function SettingRow({ definition }: SettingRowProps) {
  const {
    getSetting,
    updateSetting,
    resetSetting,
    isSettingModified,
    activeScope,
  } = useSettings();

  const value = getSetting(definition.key);
  const isModified = isSettingModified(definition.key, activeScope);

  const handleReset = () => {
    resetSetting(definition.key, activeScope);
  };

  return (
    <div className="p-4 rounded-2xl border border-border/60 bg-card/85 hover:bg-card transition-all duration-150 flex flex-col gap-2.5 shadow-2xs">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-xs text-foreground select-none">
              {definition.label}
            </span>
            {isModified && (
              <span className="text-[9px] uppercase font-mono px-2 py-0.5 rounded-full bg-amber-500/10 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold border border-amber-500/25 animate-in fade-in-0 zoom-in-95 duration-150">
                Modified
              </span>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
            {definition.description}
          </p>
          <span className="text-[10px] font-mono text-muted-foreground/50 select-all block mt-0.5">
            {definition.key}
          </span>
        </div>

        {/* Reset button if modified */}
        {isModified && (
          <button
            onClick={handleReset}
            title="Reset to default"
            className="size-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/80 shrink-0 cursor-pointer active:scale-95 transition-all duration-120"
          >
            <RotateCcw className="size-3" />
          </button>
        )}
      </div>

      {/* Value Control */}
      <div className="pt-1">
        {definition.type === "boolean" && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(value)}
              onClick={() => updateSetting(definition.key, !value, activeScope)}
              className={cn(
                "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-[background-color,transform] duration-180 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                value ? "bg-primary" : "bg-muted/80 dark:bg-white/20"
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-md ring-0 transition-transform duration-180 ease-[cubic-bezier(0.16,1,0.3,1)]",
                  value ? "translate-x-5" : "translate-x-0"
                )}
              />
            </button>
            <span className="text-xs text-foreground font-medium select-none">
              {value ? "Enabled" : "Disabled"}
            </span>
          </div>
        )}

        {definition.type === "select" && (
          <div className="flex flex-col gap-3">
            {definition.key !== "appearance.theme" && (
              <select
                value={String(value ?? definition.defaultValue)}
                onChange={(e) => {
                  const selectedOption = definition.options?.find(
                    (opt) => String(opt.value) === e.target.value
                  );
                  const targetValue = selectedOption ? selectedOption.value : e.target.value;
                  updateSetting(definition.key, targetValue, activeScope);
                }}
                className="h-8.5 w-full max-w-xs rounded-xl border border-border/70 bg-input px-3 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary cursor-pointer shadow-2xs transition-all"
              >
                {definition.options?.map((opt) => (
                  <option key={String(opt.value)} value={String(opt.value)}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}

            {definition.key === "appearance.theme" && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                {THEME_LIST.map((themeDef) => {
                  const isActive = String(value ?? definition.defaultValue) === themeDef.id;
                  const appBg = themeDef.colors.appBackground || themeDef.colors.background;
                  const sidebarBg = themeDef.colors.sidebar;
                  const editorBg = themeDef.colors.background;
                  const tabBg = themeDef.colors.secondaryPanel || themeDef.colors.card;
                  const textFg = themeDef.colors.foreground;
                  const accent = themeDef.colors.primary;
                  return (
                    <button
                      key={themeDef.id}
                      type="button"
                      onClick={() => updateSetting(definition.key, themeDef.id, activeScope)}
                      className={cn(
                        "group flex flex-col gap-1.5 rounded-xl border p-2 text-left transition-all cursor-pointer",
                        isActive
                          ? "border-primary bg-accent-muted/40 ring-1 ring-primary/40"
                          : "border-border/60 bg-background/50 hover:border-border-strong hover:bg-secondary/40"
                      )}
                    >
                      {/* Mini IDE Preview */}
                      <div
                        className="h-12 w-full rounded-lg overflow-hidden border flex flex-col"
                        style={{
                          backgroundColor: appBg,
                          borderColor: themeDef.colors.border,
                        }}
                      >
                        <div className="h-2.5 w-full flex items-center gap-1 px-1.5" style={{ backgroundColor: appBg }}>
                          <span className="size-1 rounded-full" style={{ backgroundColor: accent }} />
                          <span className="h-1 w-6 rounded-sm opacity-70" style={{ backgroundColor: tabBg }} />
                        </div>
                        <div className="flex flex-1 min-h-0">
                          <div className="w-1/4 h-full border-r" style={{ backgroundColor: sidebarBg, borderColor: themeDef.colors.sidebarBorder }} />
                          <div className="flex-1 h-full p-1.5 flex flex-col gap-1" style={{ backgroundColor: editorBg }}>
                            <div className="h-1 w-3/4 rounded-sm opacity-80" style={{ backgroundColor: textFg }} />
                            <div className="h-1 w-1/2 rounded-sm opacity-60" style={{ backgroundColor: accent }} />
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-1 px-0.5">
                        <span className="text-[11px] font-medium text-foreground truncate">
                          {themeDef.name}
                        </span>
                        {isActive && <Check className="size-3 text-primary shrink-0" />}
                      </div>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => updateSetting(definition.key, "system", activeScope)}
                  className={cn(
                    "group flex flex-col gap-1.5 rounded-xl border p-2 text-left transition-all cursor-pointer",
                    String(value ?? definition.defaultValue) === "system"
                      ? "border-primary bg-accent-muted/40 ring-1 ring-primary/40"
                      : "border-border/60 bg-background/50 hover:border-border-strong hover:bg-secondary/40"
                  )}
                >
                  <div className="h-12 w-full rounded-lg overflow-hidden border border-border flex">
                    <div className="w-1/2 h-full bg-[#181818] p-1.5 flex flex-col gap-1">
                      <div className="h-1 w-3/4 rounded-sm bg-[#e2e4e9]/80" />
                      <div className="h-1 w-1/2 rounded-sm bg-[#2f81f7]/80" />
                    </div>
                    <div className="w-1/2 h-full bg-[#f8f8f8] p-1.5 flex flex-col gap-1 border-l border-border/60">
                      <div className="h-1 w-3/4 rounded-sm bg-[#3b3b3b]/80" />
                      <div className="h-1 w-1/2 rounded-sm bg-[#005fb8]/80" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-1 px-0.5">
                    <span className="text-[11px] font-medium text-foreground truncate">
                      System Default
                    </span>
                    {String(value ?? definition.defaultValue) === "system" && (
                      <Check className="size-3 text-primary shrink-0" />
                    )}
                  </div>
                </button>
              </div>
            )}
          </div>
        )}

        {definition.type === "number" && (
          <NumberSettingInput
            definition={definition}
            value={value}
            onCommit={(val) => updateSetting(definition.key, val, activeScope)}
          />
        )}

        {definition.type === "string" && (
          <input
            type="text"
            value={String(value ?? definition.defaultValue)}
            onChange={(e) => updateSetting(definition.key, e.target.value, activeScope)}
            className="h-8.5 w-full max-w-md rounded-xl border border-border/70 bg-background/80 px-3 text-xs text-foreground font-mono focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-2xs transition-all"
          />
        )}
      </div>
    </div>
  );
}
