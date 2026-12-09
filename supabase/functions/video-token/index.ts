// Supabase Edge Function — gives a member a short-lived token to join a
// co-production meeting on the Zoom Video SDK (our own screens, no Zoom
// branding or accounts for members).
//
// Deploy:   paste into Dashboard → Edge Functions → video-token (or
//           `supabase functions deploy video-token`). Keep "Verify JWT" ON:
//           only signed-in members may call it.
// Secrets:  ZOOM_VIDEO_SDK_KEY, ZOOM_VIDEO_SDK_SECRET  (Dashboard → Edge
//           Functions → Secrets). SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are
//           provided automatically.
//
// Moderator calls (mod_calls) use the same Zoom account: the caller sends
// { callId } instead, and must be the moderator who started the call or the
// member being called. The moderator gets host powers.
//
// The caller sends { meetingId }. We check, with the service role, that the
// meeting exists, isn't over or cancelled, and that the caller is a member of
// its space (or a moderator). Facilitators get host/manager powers (mute,
// remove, breakout rooms); everyone else, moderators included, joins as a
// participant.
// Later, a LiveKit branch can be added here without changing the app screens.

// deno-lint-ignore-file no-explicit-any
// @ts-nocheck — runs in Deno on Supabase Edge, not in the Next.js build.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ZOOM_KEY = Deno.env.get("ZOOM_VIDEO_SDK_KEY");
const ZOOM_SECRET = Deno.env.get("ZOOM_VIDEO_SDK_SECRET");

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "content-type": "application/json" },
  });
}

function b64url(bytes: Uint8Array | string) {
  const data = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  let s = "";
  for (const b of data) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signHs256(payload: Record<string, unknown>, secret: string) {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify(payload));
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${header}.${body}`)));
  return `${header}.${body}.${b64url(sig)}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!ZOOM_KEY || !ZOOM_SECRET) return json({ error: "Video meetings aren't set up yet." }, 503);

  // Who is asking? (their own Supabase session token)
  // Pass the token explicitly: there's no stored session inside a function,
  // so getUser() with no argument would always fail.
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ error: "Please sign in again." }, 401);
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const { data: { user }, error: userErr } = await admin.auth.getUser(jwt);
  if (userErr || !user) return json({ error: "Please sign in again." }, 401);

  let meetingId: string | undefined;
  let callId: string | undefined;
  try { const b = await req.json(); meetingId = b?.meetingId; callId = b?.callId; } catch { /* handled below */ }

  // ── Moderator call ────────────────────────────────────────────
  if (callId) {
    if (!/^[0-9a-f-]{36}$/i.test(callId)) return json({ error: "Unknown call." }, 400);
    const { data: call } = await admin
      .from("mod_calls")
      .select("id, initiator_id, recipient_id, room_name, status, created_at")
      .eq("id", callId)
      .maybeSingle();
    if (!call) return json({ error: "Call not found." }, 404);
    const isCaller = call.initiator_id === user.id;
    if (!isCaller && call.recipient_id !== user.id) return json({ error: "This call isn't for you." }, 403);
    if (!["ringing", "accepted"].includes(call.status)
        || Date.now() - new Date(call.created_at).getTime() > 2 * 60 * 60 * 1000) {
      return json({ error: "This call has ended." }, 409);
    }
    const { data: me } = await admin.from("profiles").select("alias").eq("id", user.id).maybeSingle();
    const iat = Math.floor(Date.now() / 1000) - 30;
    const exp = iat + 2 * 60 * 60;
    const token = await signHs256({
      app_key: ZOOM_KEY,
      tpc: call.room_name,
      role_type: isCaller ? 1 : 0,
      version: 1,
      iat,
      exp,
      user_key: user.id.slice(0, 36),
      video_webrtc_mode: 1,
      audio_webrtc_mode: 1,
      cloud_recording_option: 0,
    }, ZOOM_SECRET);
    return json({
      engine: "zoom",
      token,
      topic: call.room_name,
      userName: (me?.alias ?? (isCaller ? "Moderator" : "Member")).slice(0, 50),
      canHost: isCaller,
      asModerator: false,
    });
  }

  if (!meetingId || !/^[0-9a-f-]{36}$/i.test(meetingId)) return json({ error: "Unknown meeting." }, 400);

  const { data: meeting } = await admin
    .from("copro_meetings")
    .select("id, space_id, session_name, status, is_hidden, scheduled_for, duration_minutes")
    .eq("id", meetingId)
    .maybeSingle();
  if (!meeting || meeting.is_hidden) return json({ error: "Meeting not found." }, 404);
  if (meeting.status === "ended" || meeting.status === "cancelled") {
    return json({ error: "This meeting has finished." }, 409);
  }

  const [{ data: role }, { data: profile }] = await Promise.all([
    admin.rpc("copro_role", { p_space: meeting.space_id, p_uid: user.id }),
    admin.from("profiles").select("alias, is_moderator").eq("id", user.id).maybeSingle(),
  ]);
  const isModerator = profile?.is_moderator === true;
  if (!role && !isModerator) return json({ error: "Only members of this space can join." }, 403);

  // Zoom allows one host, and only the host can run breakout rooms. Whoever joins
  // first with host powers keeps them, so only facilitators get them; otherwise a
  // moderator arriving first would take the room controls away from the facilitator.
  const canHost = role === "facilitator";
  const iat = Math.floor(Date.now() / 1000) - 30;
  const exp = iat + 2 * 60 * 60; // Zoom requires between 30 minutes and 48 hours
  const token = await signHs256({
    app_key: ZOOM_KEY,
    tpc: meeting.session_name,
    role_type: canHost ? 1 : 0,
    version: 1,
    iat,
    exp,
    // Moderators are marked "mod:…" so the host's screen can make them co-hosts
    // (mute/remove) without giving them the one host role. Zoom allows 36 characters.
    user_key: isModerator && !canHost ? `mod:${user.id.replace(/-/g, "")}` : user.id.slice(0, 36),
    video_webrtc_mode: 1,   // WebRTC: no special browser headers needed
    audio_webrtc_mode: 1,
    cloud_recording_option: 0,
  }, ZOOM_SECRET);

  // A moderator who isn't a member joins quietly, labelled as a moderator
  const userName = role ? (profile?.alias ?? "Member") : "Moderator";
  return json({
    engine: "zoom",
    token,
    topic: meeting.session_name,
    userName: userName.slice(0, 50),
    canHost,
    asModerator: !role && isModerator,
  });
});
