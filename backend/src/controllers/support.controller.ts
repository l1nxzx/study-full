import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import * as support from "../services/support.service";

// Same answer whatever the request said or the account looks like: nothing here tells a visitor
// whether an account exists or whether the details they gave fit it.
export const create = asyncHandler(async (req: Request, res: Response) => {
  res.status(201).json(await support.createRequest(req, req.body));
});

export const list = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await support.listRequests());
});

export const detail = asyncHandler(async (req: Request, res: Response) => {
  res.json(await support.getRequest(String(req.params.id)));
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  res.json(await support.updateRequest(req.user!.userId, String(req.params.id), req.body));
});
