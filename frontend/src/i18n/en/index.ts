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

// The English strings: the source every other language follows.
export const en = { common, shell, planner, notes, editor, assistant, tests, account, legal, support };

export type Messages = typeof en;
