import { NextRequest, NextResponse } from "next/server";
import { AccessToken } from "livekit-server-sdk";

export const dynamic = "force-dynamic";

async function issueToken(roomName: unknown, displayName: unknown) {
  if (
    typeof roomName !== "string" ||
    !roomName.trim() ||
    typeof displayName !== "string" ||
    !displayName.trim()
  ) {
    return NextResponse.json(
      { error: "roomName and displayName are required" },
      { status: 400 }
    );
  }

  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;

  if (!apiKey || !apiSecret) {
    return NextResponse.json(
      { error: "LiveKit server credentials are not configured" },
      { status: 500 }
    );
  }

  const cleanRoom = roomName.trim();
  const cleanName = displayName.trim();

  const token = new AccessToken(apiKey, apiSecret, {
    identity: cleanName,
    name: cleanName,
  });

  token.addGrant({
    room: cleanRoom,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
  });

  const jwt = await token.toJwt();
  return NextResponse.json({ token: jwt });
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400 }
    );
  }

  const displayName = body.displayName ?? body.participantName ?? body.name;
  return issueToken(body.roomName, displayName);
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const roomName = searchParams.get("roomName");
  const displayName =
    searchParams.get("displayName") ??
    searchParams.get("participantName") ??
    searchParams.get("name");

  return issueToken(roomName, displayName);
}
