import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/auth";
import { run, qOne } from "@/lib/db";
import { track } from "@/lib/analytics";

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json(null);
  
  const clientId = process.env.DISCORD_CLIENT_ID || process.env.DISCORD_APP_TOKEN;
  if (!clientId) return NextResponse.json({ on: false, linked: false, here: false });

  const url = new URL(req.url);
  const threadId = url.searchParams.get("thread");
  
  const linkedRow = threadId 
    ? await qOne(`select chat_id, thread_id from discord_links where user_id = $1 and thread_id = $2`, [user.id, threadId])
    : await qOne(`select chat_id, thread_id from discord_links where user_id = $1 limit 1`, [user.id]);

  return NextResponse.json({
    on: true,
    linked: !!linkedRow,
    here: linkedRow?.thread_id === threadId,
  });
}

export async function DELETE(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  
  const url = new URL(req.url);
  const threadId = url.searchParams.get("thread");

  if (threadId) {
    await run(`delete from discord_links where user_id = $1 and thread_id = $2`, [user.id, threadId]);
  } else {
    await run(`delete from discord_links where user_id = $1`, [user.id]);
  }

  track("discord_unlinked", { userId: user.id });
  return NextResponse.json({ ok: true });
}
