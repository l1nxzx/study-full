import { Router } from "express";
import { unlessSwitchedOff } from "../services/security.service";
import * as controller from "../controllers/classGroups.controller";
import { validateBody } from "../middleware/validate";
import { answersSchema, classPlacementSchema, classQuestionsSchema, classSubjectsSchema, createClassGroupSchema, transferAdminSchema, updateClassGroupSchema } from "../models/classGroup.model";

// Classes (services/classGroups.service.ts). Mounted behind requireAuth.
const router = Router();

router.get("/", controller.listMine);
// What classmates shared with your classes and groups, matched to your subjects (classFeed.service.ts).
router.get("/feed", controller.feed);
router.post("/", unlessSwitchedOff("classes"), validateBody(createClassGroupSchema), controller.create);
router.get("/:id", controller.getOne);
router.patch("/:id", validateBody(updateClassGroupSchema), controller.update);
router.delete("/:id", controller.remove);
router.post("/:id/leave", controller.leave);
router.delete("/:id/members/:userId", controller.removeMember);
router.post("/:id/admin", validateBody(transferAdminSchema), controller.transferAdmin);
router.get("/:id/notes", controller.notes);
// The class page: its subjects with what's shared in each (services/classShelf.service.ts).
router.get("/:id/shelf", controller.shelfView);
router.put("/:id/subjects", validateBody(classSubjectsSchema), controller.setSubjects);
router.put("/:id/placement", validateBody(classPlacementSchema), controller.place);
router.post("/:id/seen", controller.seen);
router.get("/:id/tests", controller.classTests);
// The class's groups: the questions (admin) and everyone's answers.
router.get("/:id/groups", controller.getGroups);
router.put("/:id/groups", validateBody(classQuestionsSchema), controller.updateGroups);
router.put("/:id/answers", validateBody(answersSchema), controller.setMyAnswers);
router.put("/:id/members/:userId/answers", validateBody(answersSchema), controller.setMemberAnswers);

export default router;
