import { visit } from "unist-util-visit";
import { parseFigure } from "@/lib/figure/spec";

// A fenced block whose language is "figure" holds a drawing or a picture with its layout and
// labels (see lib/figure/spec.ts). It is handed to the renderer as an "aiFigure" element
// carrying the block's text, which the renderer parses. A block that holds neither a drawing
// nor a picture is left alone and shows as ordinary code, so nothing the author wrote is hidden.
export function remarkFigures() {
  return (tree: any) => {
    visit(tree, "code", (node: any, index: number | undefined, parent: any) => {
      if (node.lang !== "figure" || !parent || index === undefined) return;
      if (!parseFigure(node.value)) return;
      parent.children[index] = {
        type: "figureBlock",
        data: {
          hName: "aiFigure",
          hProperties: { source: node.value, notest: node.data?.figureNoTest ? "1" : "" },
        },
        children: [],
      };
    });
  };
}
