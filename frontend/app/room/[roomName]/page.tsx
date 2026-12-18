"use client";

import { FormEvent, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { DisconnectReason } from "livekit-client";
import { LiveKitRoom, VideoConference } from "@livekit/components-react";
import "@livekit/components-styles";

export default function RoomPage() {
  const params = useParams<{ roomName: string }>();
  const router = useRouter();
  const rawRoomName = params?.roomName ?? "";
  const roomName = decodeURIComponent(
    Array.isArray(rawRoomName) ? rawRoomName[0] : rawRoomName
  );

  const [displayName, setDisplayName] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const serverUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL;

  async function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) {
      setError("Please enter your name.");
      return;
    }
    if (!serverUrl) {
      setError("NEXT_PUBLIC_LIVEKIT_URL is not configured.");
      return;
    }

    setIsJoining(true);
    setError(null);

    try {
      const response = await fetch("/api/livekit-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomName, displayName: cleanName }),
      });
      const data = (await response.json()) as { token?: string; error?: string };

      if (!response.ok || !data.token) {
        setError(data.error ?? "Failed to fetch room token.");
        return;
      }

      setToken(data.token);
    } catch {
      setError("Unable to reach /api/livekit-token.");
    } finally {
      setIsJoining(false);
    }
  }

  if (token && serverUrl) {
    return (
      <div style={{ width: "100%", height: "100dvh", background: "#111" }}>
        <LiveKitRoom
          video={true}
          audio={true}
          token={token}
          serverUrl={serverUrl}
          data-lk-theme="default"
          style={{ height: "100%" }}
          onError={(err) => {
            setError(err.message || "Connection to video room failed.");
          }}
          onDisconnected={(reason) => {
            setToken(null);
            if (reason !== undefined && reason !== DisconnectReason.CLIENT_INITIATED) {
              setError(
                "Disconnected from the video room. Check that LiveKit is reachable (for local Docker on Windows, run with --node-ip 127.0.0.1)."
              );
            }
          }}
        >
          <VideoConference />
        </LiveKitRoom>
      </div>
    );
  }

  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
        background: "var(--fm-bg, #F5F1EA)",
        color: "var(--fm-ink, #1D1B16)",
      }}
    >
      <form
        onSubmit={handleJoin}
        style={{
          width: "100%",
          maxWidth: 420,
          background: "var(--fm-surface, #FFFDF9)",
          border: "1px solid var(--fm-border, #E6DFD2)",
          borderRadius: "var(--fm-r-lg, 24px)",
          padding: 28,
          boxShadow: "0 14px 38px rgba(29, 27, 22, 0.08)",
          display: "flex",
          flexDirection: "column",
          gap: 18,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "var(--fm-muted, #6B665B)",
            }}
          >
            Video Meeting Room
          </div>
          <h1
            style={{
              margin: "6px 0 0",
              fontSize: 22,
              fontWeight: 700,
              fontFamily: "var(--fm-font-display, Inter, sans-serif)",
              color: "var(--fm-ink, #1D1B16)",
            }}
          >
            Join meeting
          </h1>
          <p
            style={{
              margin: "6px 0 0",
              fontSize: 13,
              color: "var(--fm-muted, #6B665B)",
            }}
          >
            Room:{" "}
            <span
              style={{
                display: "inline-block",
                padding: "2px 8px",
                borderRadius: 999,
                background: "var(--fm-track, #EFE8DA)",
                color: "var(--fm-ink, #1D1B16)",
                fontWeight: 600,
                fontSize: 12,
              }}
            >
              {roomName || "unnamed-room"}
            </span>
          </p>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label
            htmlFor="guest-display-name"
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: "var(--fm-ink, #1D1B16)",
            }}
          >
            Enter your name
          </label>
          <input
            id="guest-display-name"
            name="displayName"
            type="text"
            autoComplete="name"
            autoFocus
            value={displayName}
            onChange={(e) => {
              setDisplayName(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Your display name"
            required
            disabled={isJoining}
            className="field"
          />
        </div>

        {error && (
          <div
            role="alert"
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "#FCE8E6",
              color: "#B42318",
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={isJoining || !displayName.trim()}
          className="fm-btn fm-btn--dark"
          style={{
            width: "100%",
            minHeight: 46,
            justifyContent: "center",
            fontSize: 14,
            fontWeight: 600,
            opacity: isJoining || !displayName.trim() ? 0.55 : 1,
            cursor: isJoining || !displayName.trim() ? "not-allowed" : "pointer",
          }}
        >
          {isJoining ? "Joining..." : "Join Room"}
        </button>

        <button
          type="button"
          onClick={() => {
            if (typeof window !== "undefined" && window.history.length > 1) {
              router.back();
            } else {
              router.push("/startup/sessions");
            }
          }}
          className="fm-btn fm-btn--ghost"
          style={{
            width: "100%",
            minHeight: 42,
            justifyContent: "center",
            fontSize: 14,
            fontWeight: 600,
          }}
        >
          Back to Sessions
        </button>
      </form>
    </main>
  );
}
