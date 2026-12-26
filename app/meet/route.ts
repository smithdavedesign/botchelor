import { handle } from "@/lib/http";
import { meetDoor } from "@/lib/meet-door";

export const dynamic = "force-dynamic";

/**
 * The front-door test (docs/PRDs/walkable-heartsease.md, "How we'll know"): botchelor.com/meet sends each new visitor,
 * at random and for good (a cookie), through one of two doors, the walkable street or the plain page that opens on the
 * season lead's texts, as botchelor.com/meet/<the lead> does (app/meet/[who]/route.ts; lib/meet-door.ts has the rules).
 */
export const GET = handle(async (req: Request) => meetDoor(req, null));
