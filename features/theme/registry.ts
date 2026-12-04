import {
  ThemeDefinition,
  ThemeId,
  ThemePreference,
} from "./types";

export const THEME_DEFINITIONS: Record<ThemeId, ThemeDefinition> = {
  // â”€â”€â”€ DARK THEMES (7) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  "dark-modern": {
    id: "dark-modern",
    name: "Dark Modern",
    category: "dark",
    description: "Default modern VS Code dark theme with refined contrast and subtle surfaces.",
    colors: {
      background: "#181818",
      foreground: "#CCCCCC",
      card: "#202020",
      cardForeground: "#CCCCCC",
      popover: "#222222",
      popoverForeground: "#FFFFFF",
      primary: "#0078D4",
      primaryForeground: "#FFFFFF",
      secondary: "#2A2A2A",
      secondaryForeground: "#FFFFFF",
      muted: "#2A2A2A",
      mutedForeground: "#9D9D9D",
      accent: "#2A2A2A",
      accentForeground: "#FFFFFF",
      border: "#2B2B2B",
      input: "#313131",
      ring: "#0078D4",
      success: "#2EA043",
      warning: "#BB8009",
      destructive: "#F85149",
      info: "#4DAAFC",
      sidebar: "#181818",
      sidebarForeground: "#CCCCCC",
      sidebarPrimary: "#0078D4",
      sidebarPrimaryForeground: "#FFFFFF",
      sidebarAccent: "#2A2A2A",
      sidebarAccentForeground: "#FFFFFF",
      sidebarBorder: "#2B2B2B",
      sidebarRing: "#0078D4",
    },
    monaco: {
      base: "vs-dark",
      rules: [
        { token: "comment", foreground: "6A9955", fontStyle: "italic" },
        { token: "keyword", foreground: "569CD6" },
        { token: "string", foreground: "CE9178" },
        { token: "number", foreground: "B5CEA8" },
        { token: "type", foreground: "4EC9B0" },
        { token: "class", foreground: "4EC9B0" },
        { token: "function", foreground: "DCDCAA" },
        { token: "variable", foreground: "9CDCFE" },
        { token: "delimiter", foreground: "CCCCCC" },
      ],
      colors: {
        "editor.background": "#1F1F1F",
        "editor.foreground": "#CCCCCC",
        "editorCursor.foreground": "#0078D4",
        "editor.lineHighlightBackground": "#282828",
        "editorLineNumber.foreground": "#6E7681",
        "editorLineNumber.activeForeground": "#CCCCCC",
        "editor.selectionBackground": "#3A3D41",
        "editor.inactiveSelectionBackground": "#2A2D30",
        "editorIndentGuide.background": "#313131",
        "editorIndentGuide.activeBackground": "#4B4B4B",
        "editorSuggestWidget.background": "#222222",
        "editorSuggestWidget.border": "#2B2B2B",
        "editorSuggestWidget.foreground": "#CCCCCC",
        "editorSuggestWidget.selectedBackground": "#3A3D41",
        "editorSuggestWidget.highlightForeground": "#0078D4",
        "editorSuggestWidget.focusHighlightForeground": "#4DAAFC",
      },
    },
  },

  "dark-plus": {
    id: "dark-plus",
    name: "Dark+",
    category: "dark",
    description: "Classic VS Code Dark+ theme with rich syntax colors.",
    colors: {
      background: "#1E1E1E",
      foreground: "#D4D4D4",
      card: "#252526",
      cardForeground: "#D4D4D4",
      popover: "#252526",
      popoverForeground: "#D4D4D4",
      primary: "#007ACC",
      primaryForeground: "#FFFFFF",
      secondary: "#2D2D2D",
      secondaryForeground: "#D4D4D4",
      muted: "#2D2D2D",
      mutedForeground: "#858585",
      accent: "#2D2D2D",
      accentForeground: "#FFFFFF",
      border: "#3E3E42",
      input: "#3C3C3C",
      ring: "#007ACC",
      success: "#89D185",
      warning: "#CCA700",
      destructive: "#F44747",
      info: "#3794FF",
      sidebar: "#252526",
      sidebarForeground: "#D4D4D4",
      sidebarPrimary: "#007ACC",
      sidebarPrimaryForeground: "#FFFFFF",
      sidebarAccent: "#37373D",
      sidebarAccentForeground: "#FFFFFF",
      sidebarBorder: "#3E3E42",
      sidebarRing: "#007ACC",
    },
    monaco: {
      base: "vs-dark",
      rules: [
        { token: "comment", foreground: "6A9955", fontStyle: "italic" },
        { token: "keyword", foreground: "C586C0" },
        { token: "string", foreground: "CE9178" },
        { token: "number", foreground: "B5CEA8" },
        { token: "type", foreground: "4EC9B0" },
        { token: "class", foreground: "4EC9B0" },
        { token: "function", foreground: "DCDCAA" },
        { token: "variable", foreground: "9CDCFE" },
        { token: "delimiter", foreground: "D4D4D4" },
      ],
      colors: {
        "editor.background": "#1E1E1E",
        "editor.foreground": "#D4D4D4",
        "editorCursor.foreground": "#AEAFAD",
        "editor.lineHighlightBackground": "#282828",
        "editorLineNumber.foreground": "#858585",
        "editorLineNumber.activeForeground": "#C6C6C6",
        "editor.selectionBackground": "#264F78",
        "editor.inactiveSelectionBackground": "#3A3D41",
        "editorIndentGuide.background": "#404040",
        "editorIndentGuide.activeBackground": "#707070",
        "editorSuggestWidget.background": "#252526",
        "editorSuggestWidget.border": "#3E3E42",
        "editorSuggestWidget.foreground": "#D4D4D4",
        "editorSuggestWidget.selectedBackground": "#04395E",
        "editorSuggestWidget.highlightForeground": "#007ACC",
        "editorSuggestWidget.focusHighlightForeground": "#3794FF",
      },
    },
  },

  "vs-dark": {
    id: "vs-dark",
    name: "Visual Studio Dark",
    category: "dark",
    description: "Traditional Visual Studio IDE dark theme.",
    colors: {
      background: "#1E1E1E",
      foreground: "#CCCCCC",
      card: "#252526",
      cardForeground: "#CCCCCC",
      popover: "#252526",
      popoverForeground: "#CCCCCC",
      primary: "#0078D4",
      primaryForeground: "#FFFFFF",
      secondary: "#2D2D2D",
      secondaryForeground: "#FFFFFF",
      muted: "#2D2D2D",
      mutedForeground: "#A6A6A6",
      accent: "#37373D",
      accentForeground: "#FFFFFF",
      border: "#454545",
      input: "#3C3C3C",
      ring: "#0078D4",
      success: "#369432",
      warning: "#CCA700",
      destructive: "#F48771",
      info: "#007ACC",
      sidebar: "#252526",
      sidebarForeground: "#CCCCCC",
      sidebarPrimary: "#0078D4",
      sidebarPrimaryForeground: "#FFFFFF",
      sidebarAccent: "#37373D",
      sidebarAccentForeground: "#FFFFFF",
      sidebarBorder: "#454545",
      sidebarRing: "#0078D4",
    },
    monaco: {
      base: "vs-dark",
      rules: [
        { token: "comment", foreground: "57A64A", fontStyle: "italic" },
        { token: "keyword", foreground: "569CD6" },
        { token: "string", foreground: "D69D85" },
        { token: "number", foreground: "B5CEA8" },
        { token: "type", foreground: "4EC9B0" },
        { token: "class", foreground: "4EC9B0" },
        { token: "function", foreground: "DCDCAA" },
        { token: "variable", foreground: "BD63C5" },
        { token: "delimiter", foreground: "D4D4D4" },
      ],
      colors: {
        "editor.background": "#1E1E1E",
        "editor.foreground": "#CCCCCC",
        "editorCursor.foreground": "#AEAFAD",
        "editor.lineHighlightBackground": "#2A2A2A",
        "editorLineNumber.foreground": "#858585",
        "editorLineNumber.activeForeground": "#C6C6C6",
        "editor.selectionBackground": "#3A3D41",
        "editor.inactiveSelectionBackground": "#2D2D2D",
        "editorIndentGuide.background": "#333333",
        "editorIndentGuide.activeBackground": "#454545",
        "editorSuggestWidget.background": "#252526",
        "editorSuggestWidget.border": "#454545",
        "editorSuggestWidget.foreground": "#CCCCCC",
        "editorSuggestWidget.selectedBackground": "#37373D",
        "editorSuggestWidget.highlightForeground": "#0078D4",
        "editorSuggestWidget.focusHighlightForeground": "#007ACC",
      },
    },
  },

  "hc-dark": {
    id: "hc-dark",
    name: "High Contrast Dark",
    category: "dark",
    description: "Maximum accessibility dark theme with high contrast borders and vivid highlights.",
    colors: {
      background: "#000000",
      foreground: "#FFFFFF",
      card: "#000000",
      cardForeground: "#FFFFFF",
      popover: "#000000",
      popoverForeground: "#FFFFFF",
      primary: "#1AEBFF",
      primaryForeground: "#000000",
      secondary: "#121212",
      secondaryForeground: "#FFFFFF",
      muted: "#121212",
      mutedForeground: "#CCCCCC",
      accent: "#1AEBFF",
      accentForeground: "#000000",
      border: "#FFFFFF",
      input: "#000000",
      ring: "#1AEBFF",
      success: "#00FF00",
      warning: "#FFFF00",
      destructive: "#FF6B6B",
      info: "#1AEBFF",
      sidebar: "#000000",
      sidebarForeground: "#FFFFFF",
      sidebarPrimary: "#1AEBFF",
      sidebarPrimaryForeground: "#000000",
      sidebarAccent: "#1A1A1A",
      sidebarAccentForeground: "#FFFFFF",
      sidebarBorder: "#FFFFFF",
      sidebarRing: "#1AEBFF",
    },
    monaco: {
      base: "hc-black",
      rules: [
        { token: "comment", foreground: "7CA668", fontStyle: "italic" },
        { token: "keyword", foreground: "569CD6" },
        { token: "string", foreground: "CE9178" },
        { token: "number", foreground: "B5CEA8" },
        { token: "type", foreground: "4EC9B0" },
        { token: "class", foreground: "4EC9B0" },
        { token: "function", foreground: "DCDCAA" },
        { token: "variable", foreground: "9CDCFE" },
        { token: "delimiter", foreground: "FFFFFF" },
      ],
      colors: {
        "editor.background": "#000000",
        "editor.foreground": "#FFFFFF",
        "editorCursor.foreground": "#FFFFFF",
        "editor.lineHighlightBackground": "#1A1A1A",
        "editorLineNumber.foreground": "#FFFFFF",
        "editorLineNumber.activeForeground": "#FFFFFF",
        "editor.selectionBackground": "#264F78",
        "editor.inactiveSelectionBackground": "#1A1A1A",
        "editorIndentGuide.background": "#FFFFFF",
        "editorIndentGuide.activeBackground": "#1AEBFF",
        "editorSuggestWidget.background": "#000000",
        "editorSuggestWidget.border": "#FFFFFF",
        "editorSuggestWidget.foreground": "#FFFFFF",
        "editorSuggestWidget.selectedBackground": "#264F78",
        "editorSuggestWidget.highlightForeground": "#1AEBFF",
        "editorSuggestWidget.focusHighlightForeground": "#1AEBFF",
      },
    },
  },

  // â”€â”€â”€ LIGHT THEMES (7) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  "light-modern": {
    id: "light-modern",
    name: "Light Modern",
    category: "light",
    description: "Default modern VS Code light theme with crisp, clean contrast.",
    colors: {
      background: "#F8F8F8",
      foreground: "#3B3B3B",
      card: "#FFFFFF",
      cardForeground: "#3B3B3B",
      popover: "#FFFFFF",
      popoverForeground: "#1F1F1F",
      primary: "#005FB8",
      primaryForeground: "#FFFFFF",
      secondary: "#F2F2F2",
      secondaryForeground: "#1F1F1F",
      muted: "#F2F2F2",
      mutedForeground: "#616161",
      accent: "#F2F2F2",
      accentForeground: "#1F1F1F",
      border: "#E5E5E5",
      input: "#FFFFFF",
      ring: "#005FB8",
      success: "#2EA043",
      warning: "#BB8009",
      destructive: "#F85149",
      info: "#005FB8",
      sidebar: "#F8F8F8",
      sidebarForeground: "#3B3B3B",
      sidebarPrimary: "#005FB8",
      sidebarPrimaryForeground: "#FFFFFF",
      sidebarAccent: "#EAEAEA",
      sidebarAccentForeground: "#1F1F1F",
      sidebarBorder: "#E5E5E5",
      sidebarRing: "#005FB8",
    },
    monaco: {
      base: "vs",
      rules: [
        { token: "comment", foreground: "008000", fontStyle: "italic" },
        { token: "keyword", foreground: "0000FF" },
        { token: "string", foreground: "A31515" },
        { token: "number", foreground: "098658" },
        { token: "type", foreground: "267F99" },
        { token: "class", foreground: "267F99" },
        { token: "function", foreground: "795E26" },
        { token: "variable", foreground: "001080" },
        { token: "delimiter", foreground: "3B3B3B" },
      ],
      colors: {
        "editor.background": "#FFFFFF",
        "editor.foreground": "#3B3B3B",
        "editorCursor.foreground": "#005FB8",
        "editor.lineHighlightBackground": "#F7F7F7",
        "editorLineNumber.foreground": "#616161",
        "editorLineNumber.activeForeground": "#1F1F1F",
        "editor.selectionBackground": "#E5EBF1",
        "editor.inactiveSelectionBackground": "#F0F0F0",
        "editorIndentGuide.background": "#E5E5E5",
        "editorIndentGuide.activeBackground": "#B5B5B5",
        "editorSuggestWidget.background": "#FFFFFF",
        "editorSuggestWidget.border": "#E5E5E5",
        "editorSuggestWidget.foreground": "#3B3B3B",
        "editorSuggestWidget.selectedBackground": "#E5EBF1",
        "editorSuggestWidget.highlightForeground": "#005FB8",
        "editorSuggestWidget.focusHighlightForeground": "#005FB8",
      },
    },
  },

  "light-plus": {
    id: "light-plus",
    name: "Light+",
    category: "light",
    description: "Classic VS Code Light+ theme with familiar editor syntax palette.",
    colors: {
      background: "#FFFFFF",
      foreground: "#000000",
      card: "#FFFFFF",
      cardForeground: "#000000",
      popover: "#FFFFFF",
      popoverForeground: "#000000",
      primary: "#007ACC",
      primaryForeground: "#FFFFFF",
      secondary: "#ECECEC",
      secondaryForeground: "#000000",
      muted: "#F3F3F3",
      mutedForeground: "#717171",
      accent: "#E8E8E8",
      accentForeground: "#000000",
      border: "#E7E7E7",
      input: "#FFFFFF",
      ring: "#007ACC",
      success: "#008000",
      warning: "#A31515",
      destructive: "#CD3131",
      info: "#006AB1",
      sidebar: "#F3F3F3",
      sidebarForeground: "#000000",
      sidebarPrimary: "#007ACC",
      sidebarPrimaryForeground: "#FFFFFF",
      sidebarAccent: "#E5E5E5",
      sidebarAccentForeground: "#000000",
      sidebarBorder: "#E7E7E7",
      sidebarRing: "#007ACC",
    },
    monaco: {
      base: "vs",
      rules: [
        { token: "comment", foreground: "008000", fontStyle: "italic" },
        { token: "keyword", foreground: "AF00DB" },
        { token: "string", foreground: "A31515" },
        { token: "number", foreground: "098658" },
        { token: "type", foreground: "267F99" },
        { token: "class", foreground: "267F99" },
        { token: "function", foreground: "795E26" },
        { token: "variable", foreground: "001080" },
        { token: "delimiter", foreground: "000000" },
      ],
      colors: {
        "editor.background": "#FFFFFF",
        "editor.foreground": "#000000",
        "editorCursor.foreground": "#000000",
        "editor.lineHighlightBackground": "#F5F5F5",
        "editorLineNumber.foreground": "#237893",
        "editorLineNumber.activeForeground": "#0B216F",
        "editor.selectionBackground": "#ADD6FF",
        "editor.inactiveSelectionBackground": "#E5EBF1",
        "editorIndentGuide.background": "#E7E7E7",
        "editorIndentGuide.activeBackground": "#B5B5B5",
        "editorSuggestWidget.background": "#FFFFFF",
        "editorSuggestWidget.border": "#E7E7E7",
        "editorSuggestWidget.foreground": "#000000",
        "editorSuggestWidget.selectedBackground": "#ADD6FF",
        "editorSuggestWidget.highlightForeground": "#007ACC",
        "editorSuggestWidget.focusHighlightForeground": "#006AB1",
      },
    },
  },

  "vs-light": {
    id: "vs-light",
    name: "Visual Studio Light",
    category: "light",
    description: "Classic Visual Studio IDE light workbench.",
    colors: {
      background: "#F8F8F8",
      foreground: "#3B3B3B",
      card: "#F8F8F8",
      cardForeground: "#3B3B3B",
      popover: "#FFFFFF",
      popoverForeground: "#1E1E1E",
      primary: "#005FB8",
      primaryForeground: "#FFFFFF",
      secondary: "#F2F2F2",
      secondaryForeground: "#1F1F1F",
      muted: "#F0F0F0",
      mutedForeground: "#868686",
      accent: "#F2F2F2",
      accentForeground: "#1F1F1F",
      border: "#E5E5E5",
      input: "#FFFFFF",
      ring: "#005FB8",
      success: "#2EA043",
      warning: "#BB8009",
      destructive: "#F85149",
      info: "#0288D1",
      sidebar: "#F3F3F3",
      sidebarForeground: "#3B3B3B",
      sidebarPrimary: "#005FB8",
      sidebarPrimaryForeground: "#FFFFFF",
      sidebarAccent: "#E5E5E5",
      sidebarAccentForeground: "#1E1E1E",
      sidebarBorder: "#E5E5E5",
      sidebarRing: "#005FB8",
    },
    monaco: {
      base: "vs",
      rules: [
        { token: "comment", foreground: "008000", fontStyle: "italic" },
        { token: "keyword", foreground: "0000FF" },
        { token: "string", foreground: "A31515" },
        { token: "number", foreground: "098658" },
        { token: "type", foreground: "267F99" },
        { token: "class", foreground: "267F99" },
        { token: "function", foreground: "795E26" },
        { token: "variable", foreground: "001080" },
        { token: "delimiter", foreground: "3B3B3B" },
      ],
      colors: {
        "editor.background": "#FFFFFF",
        "editor.foreground": "#3B3B3B",
        "editorCursor.foreground": "#005FB8",
        "editor.lineHighlightBackground": "#F7F7F7",
        "editorLineNumber.foreground": "#868686",
        "editorLineNumber.activeForeground": "#1F1F1F",
        "editor.selectionBackground": "#E5EBF1",
        "editor.inactiveSelectionBackground": "#F0F0F0",
        "editorIndentGuide.background": "#E5E5E5",
        "editorIndentGuide.activeBackground": "#B5B5B5",
        "editorSuggestWidget.background": "#FFFFFF",
        "editorSuggestWidget.border": "#E5E5E5",
        "editorSuggestWidget.foreground": "#3B3B3B",
        "editorSuggestWidget.selectedBackground": "#E5EBF1",
        "editorSuggestWidget.highlightForeground": "#005FB8",
        "editorSuggestWidget.focusHighlightForeground": "#005FB8",
      },
    },
  },

  "hc-light": {
    id: "hc-light",
    name: "High Contrast Light",
    category: "light",
    description: "Maximum accessibility light theme with high contrast borders and clean black foregrounds.",
    colors: {
      background: "#FFFFFF",
      foreground: "#000000",
      card: "#FFFFFF",
      cardForeground: "#000000",
      popover: "#FFFFFF",
      popoverForeground: "#000000",
      primary: "#005FB8",
      primaryForeground: "#FFFFFF",
      secondary: "#EEEEEE",
      secondaryForeground: "#000000",
      muted: "#EEEEEE",
      mutedForeground: "#333333",
      accent: "#ADD6FF",
      accentForeground: "#000000",
      border: "#000000",
      input: "#FFFFFF",
      ring: "#005FB8",
      success: "#008000",
      warning: "#795E00",
      destructive: "#CD3131",
      info: "#005FB8",
      sidebar: "#FFFFFF",
      sidebarForeground: "#000000",
      sidebarPrimary: "#005FB8",
      sidebarPrimaryForeground: "#FFFFFF",
      sidebarAccent: "#EEEEEE",
      sidebarAccentForeground: "#000000",
      sidebarBorder: "#000000",
      sidebarRing: "#005FB8",
    },
    monaco: {
      base: "hc-light",
      rules: [
        { token: "comment", foreground: "008000", fontStyle: "italic" },
        { token: "keyword", foreground: "0000FF" },
        { token: "string", foreground: "A31515" },
        { token: "number", foreground: "098658" },
        { token: "type", foreground: "267F99" },
        { token: "class", foreground: "267F99" },
        { token: "function", foreground: "795E26" },
        { token: "variable", foreground: "001080" },
        { token: "delimiter", foreground: "000000" },
      ],
      colors: {
        "editor.background": "#FFFFFF",
        "editor.foreground": "#000000",
        "editorCursor.foreground": "#000000",
        "editor.lineHighlightBackground": "#F0F0F0",
        "editorLineNumber.foreground": "#000000",
        "editorLineNumber.activeForeground": "#000000",
        "editor.selectionBackground": "#ADD6FF",
        "editor.inactiveSelectionBackground": "#EEEEEE",
        "editorIndentGuide.background": "#000000",
        "editorIndentGuide.activeBackground": "#005FB8",
        "editorSuggestWidget.background": "#FFFFFF",
        "editorSuggestWidget.border": "#000000",
        "editorSuggestWidget.foreground": "#000000",
        "editorSuggestWidget.selectedBackground": "#ADD6FF",
        "editorSuggestWidget.highlightForeground": "#005FB8",
        "editorSuggestWidget.focusHighlightForeground": "#005FB8",
      },
    },
  },

  "warm-sand": {
    id: "warm-sand",
    name: "Warm Sand",
    category: "light",
    description: "Soft earthy parchment aesthetic that reduces eyestrain during prolonged writing.",
    colors: {
      background: "#F7F3EC",
      foreground: "#3F3A34",
      card: "#FFFCF7",
      cardForeground: "#3F3A34",
      popover: "#FFFCF7",
      popoverForeground: "#29251F",
      primary: "#B45309",
      primaryForeground: "#FFFFFF",
      secondary: "#EEE7DA",
      secondaryForeground: "#29251F",
      muted: "#EEE7DA",
      mutedForeground: "#7A7166",
      accent: "#EEE7DA",
      accentForeground: "#29251F",
      border: "#DED4C5",
      input: "#FFFDF9",
      ring: "#B45309",
      success: "#15803D",
      warning: "#B45309",
      destructive: "#DC2626",
      info: "#2563EB",
      sidebar: "#F4EFE6",
      sidebarForeground: "#3F3A34",
      sidebarPrimary: "#B45309",
      sidebarPrimaryForeground: "#FFFFFF",
      sidebarAccent: "#EEE7DA",
      sidebarAccentForeground: "#29251F",
      sidebarBorder: "#DED4C5",
      sidebarRing: "#B45309",
    },
    monaco: {
      base: "vs",
      rules: [
        { token: "comment", foreground: "7A7166", fontStyle: "italic" },
        { token: "keyword", foreground: "B45309" },
        { token: "string", foreground: "15803D" },
        { token: "number", foreground: "DC2626" },
        { token: "type", foreground: "92400E" },
        { token: "class", foreground: "92400E" },
        { token: "function", foreground: "B45309" },
        { token: "variable", foreground: "29251F" },
        { token: "delimiter", foreground: "7A7166" },
      ],
      colors: {
        "editor.background": "#FFFCF7",
        "editor.foreground": "#3F3A34",
        "editorCursor.foreground": "#B45309",
        "editor.lineHighlightBackground": "#F8F3EA",
        "editorLineNumber.foreground": "#7A7166",
        "editorLineNumber.activeForeground": "#29251F",
        "editor.selectionBackground": "#E8DCC8",
        "editor.inactiveSelectionBackground": "#EEE7DA",
        "editorIndentGuide.background": "#DED4C5",
        "editorIndentGuide.activeBackground": "#B45309",
        "editorSuggestWidget.background": "#FFFCF7",
        "editorSuggestWidget.border": "#DED4C5",
        "editorSuggestWidget.foreground": "#3F3A34",
        "editorSuggestWidget.selectedBackground": "#E8DCC8",
        "editorSuggestWidget.highlightForeground": "#B45309",
        "editorSuggestWidget.focusHighlightForeground": "#92400E",
      },
    },
  },

};

export const THEME_LIST: ThemeDefinition[] = Object.values(THEME_DEFINITIONS);

export const DARK_THEMES: ThemeDefinition[] = THEME_LIST.filter(
  (t) => t.category === "dark"
);

export const LIGHT_THEMES: ThemeDefinition[] = THEME_LIST.filter(
  (t) => t.category === "light"
);

/**
 * Safely maps any legacy or arbitrary stored theme name to a supported ThemeId or "system".
 */
export function migrateLegacyTheme(rawTheme: string | null | undefined): ThemeId | "system" {
  if (!rawTheme || typeof rawTheme !== "string") return "dark-modern";
  const normalized = rawTheme.trim().toLowerCase();
  switch (normalized) {
    case "dark":
    case "github-dark":
    case "dark-modern":
    case "midnight-blue":
    case "dracula":
    case "tokyo-night":
    case "graphite":
    case "one-dark-pro":
    case "forest-dark":
    case "monokai":
      return "dark-modern";
    case "light":
    case "light-modern":
    case "arctic-blue":
    case "mint-light":
      return "light-modern";
    case "vs-dark":
      return "vs-dark";
    case "vs-light":
      return "vs-light";
    case "hc-dark":
      return "hc-dark";
    case "hc-light":
      return "hc-light";
    case "dark-plus":
      return "dark-plus";
    case "light-plus":
      return "light-plus";
    case "warm-sand":
      return "warm-sand";
    case "system":
      return "system";
    default:
      if (normalized.includes("light")) return "light-modern";
      return "dark-modern";
  }
}

/**
 * Checks whether a given theme preference represents a dark appearance.
 */
export function isDarkTheme(theme: string | null | undefined): boolean {
  const resolved = migrateLegacyTheme(theme);
  if (resolved === "system") {
    if (typeof window !== "undefined" && window.matchMedia) {
      return window.matchMedia("(prefers-color-scheme: dark)").matches;
    }
    return true;
  }
  return [
    "dark-modern",
    "dark-plus",
    "vs-dark",
    "hc-dark",
  ].includes(resolved);
}

/**
 * Resolves any theme preference (including "system") to an actual concrete ThemeDefinition.
 */
export function resolveTheme(
  preference: ThemePreference | string | null | undefined,
  prefersDark = true
): ThemeDefinition {
  const resolvedId = migrateLegacyTheme(preference);
  if (resolvedId === "system") {
    const concreteId: ThemeId = prefersDark ? "dark-modern" : "light-modern";
    return THEME_DEFINITIONS[concreteId];
  }
  return THEME_DEFINITIONS[resolvedId] || THEME_DEFINITIONS["dark-modern"];
}

