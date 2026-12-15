"use client";

import Editor, { type Monaco } from "@monaco-editor/react";

interface BotEditorProps {
  value: string;
  onChange: (value: string) => void;
}

function handleBeforeMount(monaco: Monaco) {
  monaco.editor.defineTheme("parchment-ink", {
    base: "vs",
    inherit: true,
    rules: [
      { token: "comment", foreground: "8A7358", fontStyle: "italic" },
      { token: "keyword", foreground: "842020", fontStyle: "bold" },
      { token: "string", foreground: "2F5948" },
      { token: "number", foreground: "293F52", fontStyle: "bold" },
      { token: "identifier", foreground: "2A1F16" },
      { token: "delimiter", foreground: "6D5640" },
    ],
    colors: {
      "editor.background": "#F7F0DF",
      "editor.foreground": "#2A1F16",
      "editorLineNumber.foreground": "#9E876A",
      "editorLineNumber.activeForeground": "#842020",
      "editor.lineHighlightBackground": "#EFE4CB",
      "editorCursor.foreground": "#842020",
      "editor.selectionBackground": "#DECBA8",
      "editorIndentGuide.background1": "#E2D4B7",
      "editorGutter.background": "#F2E8D2",
    },
  });
}

export default function BotEditor({ value, onChange }: BotEditorProps) {
  return (
    <div className="overflow-hidden rounded-[22px] border border-[#BFA883] bg-[#F7F0DF] shadow-[inset_0_2px_12px_rgba(68,50,28,0.09)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D5C2A1] bg-[#EAE0C9] px-5 py-2.5 text-xs text-[#5A4634]">
        <div className="flex items-baseline gap-2.5">
          <span className="font-script text-2xl leading-none text-[#842020]">
            Manuscrit
          </span>
          <span className="italic">strategy.py</span>
        </div>
        <span className="text-[11px] tracking-wide text-[#6D5640]">
          Python 3 · AST Sandbox · 2.0s Limit
        </span>
      </div>

      <Editor
        height="340px"
        defaultLanguage="python"
        theme="parchment-ink"
        beforeMount={handleBeforeMount}
        value={value}
        onChange={(val) => onChange(val ?? "")}
        options={{
          minimap: { enabled: false },
          fontSize: 13.5,
          lineHeight: 23,
          tabSize: 4,
          insertSpaces: true,
          scrollBeyondLastLine: false,
          padding: { top: 16, bottom: 16 },
          automaticLayout: true,
        }}
      />
    </div>
  );
}
