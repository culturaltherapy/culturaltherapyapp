"use client";
// VideoEngine backed by the Zoom Video SDK for Web (@zoom/videosdk).
// Members never see Zoom: we render everything ourselves. WebRTC video and
// audio modes are requested in the token (see the video-token function), so
// no special cross-origin isolation headers are needed.

import type { BreakoutRoom, BreakoutState, JoinOptions, Participant, VideoEngine, VideoEvents } from "./types";

type Listeners = { [K in keyof VideoEvents]?: Set<VideoEvents[K]> };

const VIDEO_360P = 2; // VideoQuality.Video_360P
// Send the camera's whole picture. Zoom otherwise crops every camera to
// 16:9, cutting the sides off ordinary 4:3 webcams and most of an upright
// phone's picture.
const CAPTURE = { originalRatio: true } as const;

export async function createZoomEngine(): Promise<VideoEngine> {
  const ZoomVideo: any = (await import("@zoom/videosdk")).default;
  const client: any = ZoomVideo.createClient();
  let stream: any = null;
  let subsession: any = null;
  let joined = false;
  let breakoutState: BreakoutState = "not_started";
  let pendingRooms: BreakoutRoom[] = []; // created but not opened yet
  // Who the facilitator has put where before the rooms open (user id -> room id, "" = main meeting).
  // Kept apart from Zoom's room list, which Zoom refreshes and which doesn't know these choices.
  const pendingAssign = new Map<number, string>();
  const pendingNames = new Map<string, string>(); // room id -> new name, before opening
  // Zoom keeps the host in the main meeting when rooms open; if the host put
  // themselves in a room, we take them there once the rooms are open.
  let joinAfterOpen: string | null = null;
  const listeners: Listeners = {};
  // Each camera's real shape (width ÷ height), so its video box can show the
  // whole picture rather than a 16:9 crop
  const ratios = new Map<number, number>();
  const players = new Map<number, HTMLElement>();
  const applyRatio = (id: number) => {
    const el = players.get(id), r = ratios.get(id);
    if (el && r) el.style.aspectRatio = String(r);
  };
  const offs: (() => void)[] = [];

  function emit<K extends keyof VideoEvents>(event: K, ...args: Parameters<VideoEvents[K]>) {
    listeners[event]?.forEach((cb) => (cb as any)(...args));
  }

  function toParticipant(u: any): Participant {
    const me = client.getCurrentUserInfo?.();
    return {
      id: u.userId,
      name: u.displayName ?? "Member",
      isMe: !!me && u.userId === me.userId,
      isHost: !!(u.isHost || u.isManager),
      isMainHost: !!u.isHost,
      videoOn: !!u.bVideoOn,
      muted: u.muted !== false,
      sharing: !!u.sharerOn,
    };
  }

  const participants = (): Participant[] => (joined ? (client.getAllUser?.() ?? []).map(toParticipant) : []);
  const emitParticipants = () => emit("participants", participants());

  function readRooms(): BreakoutRoom[] {
    const list: any[] = subsession?.getSubsessionList?.() ?? [];
    const base: BreakoutRoom[] = list.length
      ? list.map((r) => ({
          id: r.subsessionId,
          name: roomName(r.subsessionName),
          participants: (r.userList ?? []).map((u: any) => ({ id: u.userId, name: u.displayName ?? "Member" })),
        }))
      : pendingRooms;
    if (breakoutState === "open" || breakoutState === "closing") return base;
    const names = new Map(participants().map((p) => [p.id, p.name]));
    return base.map((r) => ({
      ...r,
      name: pendingNames.get(r.id) ?? r.name,
      participants: [
        ...r.participants.filter((p) => !pendingAssign.has(p.id)),
        ...[...pendingAssign].filter(([, room]) => room === r.id).map(([id]) => ({ id, name: names.get(id) ?? "Member" })),
      ],
    }));
  }

  function listen(event: string, cb: (p: any) => void) {
    client.on(event, cb);
    offs.push(() => client.off(event, cb));
  }

  // Zoom names new rooms "Subsession 1", "Subsession 2"... Show our own wording.
  const roomName = (n?: string) => (n ?? "").replace(/^Subsession\s*(\d+)$/i, "Room $1") || "Room";

  const STATUS: Record<number, BreakoutState> = { 1: "not_started", 2: "open", 3: "closing", 4: "closed" };
  const HELP: Record<number, "received" | "busy" | "ignored" | "already_here"> = { 0: "received", 1: "busy", 2: "ignored", 3: "already_here" };

  const engine: VideoEngine = {
    name: "zoom",

    async join(opts: JoinOptions) {
      await client.init("en-US", "Global", {
        patchJsMedia: true,
        leaveOnPageUnload: true,
        enforceMultipleVideos: { disableRenderLimits: true },
      });
      await client.join(opts.topic, opts.token, opts.userName);
      joined = true;
      stream = client.getMediaStream();
      subsession = client.getSubsessionClient?.() ?? null;

      // If we're the host, moderators (marked in their meeting pass) become managers,
      // so they can mute or remove someone without taking over the room controls.
      const promoted = new Set<number>();
      const promoteModerators = () => {
        if (!client.isHost?.()) return;
        for (const u of client.getAllUser?.() ?? []) {
          if (String(u.userKey ?? u.userIdentity ?? "").startsWith("mod:") && !u.isManager && !u.isHost && !promoted.has(u.userId)) {
            promoted.add(u.userId);
            Promise.resolve(client.makeManager(u.userId)).catch((e: unknown) => {
              promoted.delete(u.userId);
              console.warn("[copro] couldn't make a moderator co-host", e);
            });
          }
        }
      };
      // If a moderator has ended up as host (Zoom hands host to a co-host when the
      // facilitator drops out or reloads), give it back to a facilitator as soon
      // as one is in the meeting. Facilitators join with host powers, so when the
      // host spot is taken they arrive as co-hosts that aren't marked "mod:".
      let handingBack = false;
      const handBackHost = () => {
        if (handingBack || !client.isHost?.()) return;
        const me = client.getCurrentUserInfo?.();
        if (!String(me?.userKey ?? "").startsWith("mod:")) return;
        const facilitator = (client.getAllUser?.() ?? []).find((u: any) =>
          u.userId !== me.userId && u.isManager && !String(u.userKey ?? "").startsWith("mod:"));
        if (!facilitator) return;
        handingBack = true;
        Promise.resolve(client.makeHost(facilitator.userId))
          .then(() => console.info("[copro] handed host back to the facilitator"))
          .catch((e: unknown) => console.warn("[copro] couldn't hand host back", e))
          .finally(() => { handingBack = false; });
      };
      const tidyRoles = () => { promoteModerators(); handBackHost(); };

      listen("user-added", () => { tidyRoles(); emitParticipants(); });
      listen("user-removed", emitParticipants);
      listen("user-updated", () => { tidyRoles(); emitParticipants(); });
      tidyRoles();
      listen("peer-video-state-change", (p) => { emit("videoChange", p.userId, p.action === "Start"); emitParticipants(); });
      listen("active-speaker", (p) => emit("activeSpeaker", Array.isArray(p) && p[0] ? p[0].userId : null));
      listen("active-share-change", (p) => emit("shareChange", p.state === "Active" ? p.userId : null));
      listen("passively-stop-share", () => emit("shareChange", null));
      listen("connection-change", (p) => {
        if (!joined && p.state === "Closed") return;   // we chose to leave
        const map: Record<string, "connected" | "reconnecting" | "closed" | "failed"> = {
          Connected: "connected", Reconnecting: "reconnecting", Closed: "closed", Fail: "failed",
        };
        emit("connection", map[p.state] ?? "connected", p.reason);
        // Moving between rooms reconnects us: refresh where we are, however the move happened
        if (p.state === "Connected") {
          emit("breakoutCurrent", engine.breakouts.current());
          emit("breakoutRooms", readRooms());
          emitParticipants();
        }
      });
      listen("subsession-state-change", (p) => {
        breakoutState = STATUS[p.status] ?? "not_started";
        // Zoom sends state updates while rooms are closed too; only forget unsaved
        // choices once the rooms have actually opened (they're sent with open()).
        if (breakoutState === "open") { pendingRooms = []; pendingAssign.clear(); pendingNames.clear(); }
        emit("breakoutState", breakoutState);
        emit("breakoutRooms", readRooms());
        emit("breakoutCurrent", engine.breakouts.current());
        if (breakoutState === "open" && joinAfterOpen) {
          const roomId = joinAfterOpen;
          joinAfterOpen = null;
          // Rooms take a moment to be ready after opening, so try a few times
          // (Don't trust getCurrentSubsession here: for the host it reports the
          // room they're assigned to even while they're still in the main meeting.)
          void (async () => {
            console.info("[copro] rooms open: taking you to the room you chose");
            for (const wait of [500, 1500, 3000, 5000]) {
              await new Promise((r) => setTimeout(r, wait));
              if (!joined || breakoutState !== "open") return;
              try {
                await subsession.joinSubsession(roomId);
                console.info("[copro] joined the room you chose");
                break;
              } catch (e) { console.warn("[copro] couldn't join the chosen room yet", e); }
            }
            emit("breakoutCurrent", engine.breakouts.current());
          })();
        }
      });
      listen("subsession-user-update", () => emit("breakoutRooms", readRooms()));
      listen("main-session-user-updated", () => emit("breakoutRooms", readRooms()));
      listen("subsession-invite-to-join", (p) => emit("breakoutInvite", { id: p.subsessionId, name: roomName(p.subsessionName) }));
      listen("subsession-broadcast-message", (p) => emit("breakoutBroadcast", { from: "Facilitator", text: p.message ?? "" }));
      listen("subsession-countdown", (p) => emit("breakoutCountdown", p.countdown ?? 0));
      listen("subsession-ask-for-help", (p) => emit("breakoutHelpRequest", {
        userId: p.userId, name: p.displayName ?? "Member", roomId: p.subsessionId, roomName: roomName(p.subsessionName),
      }));
      listen("video-aspect-ratio-change", (p: any) => {
        if (!p?.userId || !p?.aspectRatio) return;
        ratios.set(p.userId, p.aspectRatio);
        applyRatio(p.userId);
      });
      listen("subsession-ask-for-help-response", (p) => emit("breakoutHelpResponse", HELP[p.result] ?? "received"));

      emitParticipants();
      emit("connection", "connected");

      // Audio and camera start in the background, so an unanswered (or blocked)
      // permission prompt can't leave someone stuck on "Connecting…".
      // Audio joins muted (product rule: mic off). If the microphone is
      // refused, fall back to listen-only so they can still hear everyone.
      void (async () => {
        try { await stream.startAudio({ mute: !opts.micOn }); }
        catch { try { await stream.startAudio({ speakerOnly: true }); } catch { /* user can retry from the mic button */ } }
        if (opts.cameraOn) { try { await stream.startVideo(CAPTURE); } catch { /* camera blocked: stays off */ } }
        if (joined) emitParticipants();
      })();
    },

    async leave(endForAll = false) {
      if (!joined) return;
      joined = false;   // first, so our own leave isn't reported as "the meeting has ended"
      try { await client.leave(endForAll && engine.isHost()); } catch { /* already gone */ }
    },

    async startCamera() { await stream?.startVideo(CAPTURE); emitParticipants(); },
    async stopCamera() { await stream?.stopVideo(); emitParticipants(); },
    async mute() {
      if (!stream) return;
      if (client.getCurrentUserInfo?.()?.audio === "") await stream.startAudio({ mute: true });
      else await stream.muteAudio();
      emitParticipants();
    },
    async unmute() {
      if (!stream) return;
      if (client.getCurrentUserInfo?.()?.audio === "") await stream.startAudio();
      else await stream.unmuteAudio();
      emitParticipants();
    },
    screenShareNeedsVideoElement: () => !!stream?.isStartShareScreenWithVideoElement?.(),
    async startScreenShare(target) { await stream?.startShareScreen(target); },
    async stopScreenShare() { await stream?.stopShareScreen(); },

    async attachVideo(participantId, container) {
      const el = await stream?.attachVideo(participantId, VIDEO_360P);
      if (el && el instanceof HTMLElement) {
        container.appendChild(el);
        players.set(participantId, el);
        applyRatio(participantId);
      }
      return () => {
        if (players.get(participantId) === el) players.delete(participantId);
        stream?.detachVideo(participantId).then((r: any) => {
          (Array.isArray(r) ? r : [r]).forEach((e: any) => e?.remove?.());
        }).catch(() => undefined);
      };
    },
    async attachShare(participantId, container) {
      const el = await stream?.attachShareView?.(participantId);
      if (el && el instanceof HTMLElement) container.appendChild(el);
      return () => {
        Promise.resolve(stream?.detachShareView?.(participantId)).then((r: any) => {
          (Array.isArray(r) ? r : [r]).forEach((e: any) => e?.remove?.());
        }).catch(() => undefined);
      };
    },

    participants,
    me: () => {
      const u = joined ? client.getCurrentUserInfo?.() : null;
      return u ? toParticipant(u) : null;
    },
    isHost: () => !!(client.isHost?.() || client.isManager?.()),
    async muteParticipant(id) { await stream?.muteAudio(id); },
    async removeParticipant(id) { await client.removeUser(id); },

    async makeHost(participantId) { await client.makeHost(participantId); emitParticipants(); },

    breakouts: {
      supported: () => !!subsession,
      canManage: () => !!client.isHost?.(),
      async rename(roomId, name) {
        if (breakoutState === "open" || breakoutState === "closing") throw new Error("Rooms can only be renamed before they open.");
        const clean = name.trim().slice(0, 60);
        if (clean) pendingNames.set(roomId, clean); else pendingNames.delete(roomId);
        emit("breakoutRooms", readRooms());
      },
      state: () => breakoutState,
      rooms: readRooms,
      current: () => {
        const c = subsession?.getCurrentSubsession?.();
        return c?.subsessionId ? { id: c.subsessionId, name: roomName(c.subsessionName) } : null;
      },
      async create(count, assign) {
        const res = await subsession.createSubsessions(count, assign === "auto" ? 1 : 2);
        if (res instanceof Error) throw res;
        pendingAssign.clear();
        pendingNames.clear();
        pendingRooms = (res as any[]).map((r) => ({
          id: r.subsessionId,
          name: roomName(r.subsessionName),
          participants: (r.userList ?? []).map((u: any) => ({ id: u.userId, name: u.displayName ?? "Member" })),
        }));
        emit("breakoutRooms", readRooms());
        return readRooms();
      },
      async assign(participantId, roomId) {
        if (breakoutState === "open") {
          const isMe = participantId === client.getCurrentUserInfo?.()?.userId;
          if (!roomId) {
            if (isMe) await subsession.leaveSubsession();
            else await subsession.moveBackToMainSession(participantId);
            emit("breakoutRooms", readRooms());
            return;
          }
          if (isMe) {
            await subsession.joinSubsession(roomId);
            emit("breakoutCurrent", engine.breakouts.current());
          } else {
            const inARoom = readRooms().some((r) => r.participants.some((p) => p.id === participantId));
            if (inARoom && subsession.moveUserToSubsession) await subsession.moveUserToSubsession(participantId, roomId);
            else await subsession.assignUserToSubsession(participantId, roomId);
          }
          emit("breakoutRooms", readRooms());
          return;
        }
        // Before opening: remember the choice (survives Zoom refreshing its list)
        pendingAssign.set(participantId, roomId);
        emit("breakoutRooms", readRooms());
      },
      async open({ minutes, autoReturn = true }) {
        const myId = client.getCurrentUserInfo?.()?.userId;
        joinAfterOpen = client.isHost?.()
          ? readRooms().find((r) => r.participants.some((p) => p.id === myId))?.id ?? null
          : null;
        console.info("[copro] opening rooms", { youChoseARoom: !!joinAfterOpen });
        const list = readRooms().map((r) => ({
          subsessionId: r.id,
          subsessionName: r.name,
          userList: r.participants.map((p) => ({ userId: p.id })),
        }));
        await subsession.openSubsessions(list, {
          isAutoJoinSubsession: true,
          isBackToMainSessionEnabled: true,
          isTimerEnabled: !!minutes,
          timerDuration: minutes ? minutes * 60 : 1800,
          isTimerAutoEnabled: !!minutes && autoReturn,
          waitSeconds: 60,
        });
      },
      async closeAll() { await subsession.closeAllSubsessions(); },
      async broadcast(text) { await subsession.broadcast(text); },
      async join(roomId) { await subsession.joinSubsession(roomId); emit("breakoutCurrent", engine.breakouts.current()); },
      async leave() { await subsession.leaveSubsession(); emit("breakoutCurrent", null); },
      async askForHelp() {
        try { await subsession.askForHelp(); }
        catch (e) { console.warn("[copro] ask for help was refused", e); throw e; }
      },
    },

    on(event, cb) {
      (listeners[event] ??= new Set() as any).add(cb as any);
      return () => { listeners[event]?.delete(cb as any); };
    },

    destroy() {
      offs.forEach((off) => off());
      offs.length = 0;
      if (joined) { client.leave().catch(() => undefined); joined = false; }
      try { ZoomVideo.destroyClient?.(); } catch { /* ignore */ }
    },
  };

  return engine;
}
