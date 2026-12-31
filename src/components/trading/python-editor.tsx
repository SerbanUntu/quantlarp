"use client";

import { indentLess, indentMore } from "@codemirror/commands";
import { python } from "@codemirror/lang-python";
import { countColumn, EditorSelection, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { getCM, vim } from "@replit/codemirror-vim";
import CodeMirror from "@uiw/react-codemirror";
import { useTheme } from "next-themes";

const TAB_SIZE = 4;

function indent(view: EditorView): boolean {
  const vimState = getCM(view)?.state.vim;
  if (vimState && !vimState.insertMode) return true;
  const { state } = view;
  if (state.selection.ranges.some(({ empty }) => !empty)) return indentMore(view);
  const change = state.changeByRange(({ head }) => {
    const line = state.doc.lineAt(head);
    const column = countColumn(line.text, TAB_SIZE, head - line.from);
    const spaces = " ".repeat(TAB_SIZE - (column % TAB_SIZE));
    return {
      changes: { from: head, insert: spaces },
      range: EditorSelection.cursor(head + spaces.length),
    };
  });
  view.dispatch(change, { scrollIntoView: true, userEvent: "input" });
  return true;
}

const EXTENSIONS = [
  python(),
  keymap.of([{ key: "Tab", run: indent, shift: indentLess }]),
  EditorView.theme({
    "&": { fontSize: "13px", backgroundColor: "var(--card) !important" },
    ".cm-gutters": { backgroundColor: "var(--card) !important", border: "none" },
    ".cm-scroller": { fontFamily: "var(--font-plex-mono)", lineHeight: "1.55" },
    ".cm-panels": {
      backgroundColor: "var(--card) !important",
      color: "var(--muted-foreground) !important",
    },
    ".cm-panels-bottom": { borderTop: "1px solid var(--border) !important" },
    ".cm-vim-panel": { fontFamily: "var(--font-plex-mono)", padding: "4px 12px" },
    ".cm-vim-panel input": { color: "var(--foreground)" },
  }),
];

const VIM_EXTENSIONS = [Prec.highest(vim({ status: true })), ...EXTENSIONS];

interface Props {
  code: string;
  usesVim: boolean;
  onChange: (code: string) => void;
}

/** A code editor for Python, with optional Vim keys. */
export function PythonEditor({ code, usesVim, onChange }: Props) {
  const { resolvedTheme } = useTheme();
  return (
    <CodeMirror
      aria-label="Bot code"
      className="min-h-0 flex-1 overflow-hidden"
      height="100%"
      style={{ height: "100%" }}
      basicSetup={{ tabSize: TAB_SIZE, foldGutter: false }}
      indentWithTab={false}
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      extensions={usesVim ? VIM_EXTENSIONS : EXTENSIONS}
      value={code}
      onChange={onChange}
    />
  );
}
