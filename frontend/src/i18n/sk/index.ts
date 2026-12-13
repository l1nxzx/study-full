import type { Messages } from "../en";
import { account } from "./account";
import { assistant } from "./assistant";
import { common } from "./common";
import { editor } from "./editor";
import { notes } from "./notes";
import { planner } from "./planner";
import { shell } from "./shell";
import { tests } from "./tests";
import { legal } from "./legal";
import { support } from "./support";

// Slovak. Same keys as English (checked by the `Messages` type), written as natural Slovak
// rather than word for word. Glossary and tone: docs/I18N.md.
export const sk: Messages = { common, shell, planner, notes, editor, assistant, tests, account, legal, support };
