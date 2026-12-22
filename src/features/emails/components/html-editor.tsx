import { forwardRef, useImperativeHandle, useRef } from "react";
import CodeMirror, { EditorView, type ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { html } from "@codemirror/lang-html";

import { useThemeDark } from "@/features/emails/components/use-theme-dark";

export type HtmlEditorHandle = {
  /** Inserts text at the cursor (or replaces the selection) and focuses the editor. */
  insert: (text: string) => void;
};

const EXTENSIONS = [html({ autoCloseTags: true }), EditorView.lineWrapping];

/** CodeMirror HTML editor for e-mail templates and layouts (LTR, wraps long lines). */
export const HtmlEditor = forwardRef<HtmlEditorHandle, {
  value: string;
  onChange: (value: string) => void;
  readOnly?: boolean;
  height?: string;
  label: string;
}>(function HtmlEditor({ value, onChange, readOnly, height = "560px", label }, ref) {
  const editor = useRef<ReactCodeMirrorRef>(null);
  const dark = useThemeDark();

  useImperativeHandle(ref, () => ({
    insert(text: string) {
      const view = editor.current?.view;
      if (!view) return;
      const { from, to } = view.state.selection.main;
      view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length } });
      view.focus();
    },
  }));

  return (
    <div className="ma-em-editor">
      <CodeMirror
        ref={editor}
        value={value}
        height={height}
        theme={dark ? "dark" : "light"}
        extensions={EXTENSIONS}
        readOnly={readOnly}
        editable={!readOnly}
        onChange={onChange}
        aria-label={label}
        basicSetup={{ foldGutter: true, highlightActiveLine: !readOnly }}
      />
    </div>
  );
});
