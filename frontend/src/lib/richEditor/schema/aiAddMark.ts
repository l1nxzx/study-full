import { Mark, mergeAttributes } from "@tiptap/core";
import { tr } from "@/i18n";

// Text the AI added during transcription (<aiadd>...</aiadd>). It stays marked while you
// format the note, so it survives a visual edit and is still distinguishable from your own
// writing afterwards. Not inclusive: typing at its edge writes plain text, not more "AI" text.
export const AiAddMark = Mark.create({
  name: "aiAdd",
  inclusive: false,
  excludes: "code",

  parseHTML() {
    return [{ tag: "span[data-ai-add]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-ai-add": "",
        title: tr().editor.aiAdd.title,
        class: "underline decoration-accent/60 decoration-dashed underline-offset-4",
      }),
      0,
    ];
  },
});
