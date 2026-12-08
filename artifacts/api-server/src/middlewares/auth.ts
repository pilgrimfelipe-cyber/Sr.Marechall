import { clerkClient, getAuth } from "@clerk/express";
import type { NextFunction, Request, Response } from "express";

export function requireUser(req: Request, res: Response, next: NextFunction) {
  const { userId } = getAuth(req);
  if (!userId) {
    res.status(401).json({ error: "Autenticação necessária" });
    return;
  }
  next();
}

export async function isAdministrator(userId: string): Promise<boolean> {
  const configuredEmail = (process.env.SRMARECHAL_ADMIN_EMAIL ?? process.env.PUREMIND_ADMIN_EMAIL)?.trim().toLowerCase();
  if (!configuredEmail) return false;

  try {
    const user = await clerkClient.users.getUser(userId);
    return user.emailAddresses.some(
      (address) =>
        address.emailAddress.trim().toLowerCase() === configuredEmail &&
        address.verification?.status === "verified",
    );
  } catch {
    return false;
  }
}

export async function requireAdministrator(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const { userId } = getAuth(req);
  if (!userId) {
    res.status(401).json({ error: "Autenticação necessária" });
    return;
  }

  if (!(await isAdministrator(userId))) {
    res.status(403).json({ error: "Acesso restrito ao administrador" });
    return;
  }

  next();
}
