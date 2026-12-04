// Our own interface for video meetings. Meeting screens only talk to this,
// never to a vendor SDK, so the engine underneath can change (Zoom Video SDK
// now, LiveKit later) without touching the screens. Only features every
// engine supports belong here.

export type Participant = {
  id: number;            // engine's participant id
  name: string;
  isMe: boolean;
  isHost: boolean;       // host or manager (can mute/remove)
  isMainHost: boolean;   // the one host (runs breakout rooms)
  videoOn: boolean;
  muted: boolean;
  sharing: boolean;
};

export type BreakoutRoom = {
  id: string;
  name: string;
  participants: { id: number; name: string }[];
};

export type BreakoutState = "not_started" | "open" | "closing" | "closed";

export type JoinOptions = {
  token: string;
  topic: string;
  userName: string;
  cameraOn: boolean;   // product rule: on by default
  micOn: boolean;      // product rule: off by default
};

export type VideoEvents = {
  participants: (list: Participant[]) => void;
  activeSpeaker: (id: number | null) => void;
  videoChange: (id: number, on: boolean) => void;
  shareChange: (id: number | null) => void;
  chat: (msg: { from: string; text: string; at: number; mine?: boolean }) => void;
  connection: (state: "connected" | "reconnecting" | "closed" | "failed", reason?: string) => void;
  breakoutState: (state: BreakoutState) => void;
  breakoutRooms: (rooms: BreakoutRoom[]) => void;
  breakoutInvite: (room: { id: string; name: string }) => void;
  breakoutBroadcast: (msg: { from: string; text: string }) => void;
  breakoutCountdown: (secondsLeft: number) => void;
  breakoutHelpRequest: (req: { userId: number; name: string; roomId: string; roomName: string }) => void;
  breakoutHelpResponse: (result: "received" | "busy" | "ignored" | "already_here") => void;
  breakoutCurrent: (room: { id: string; name: string } | null) => void;
};

export interface VideoEngine {
  readonly name: "zoom" | "livekit";
  join(opts: JoinOptions): Promise<void>;
  /** endForAll: hosts can end the meeting for everyone */
  leave(endForAll?: boolean): Promise<void>;

  startCamera(): Promise<void>;
  stopCamera(): Promise<void>;
  mute(): Promise<void>;
  unmute(): Promise<void>;
  startScreenShare(target: HTMLVideoElement | HTMLCanvasElement): Promise<void>;
  stopScreenShare(): Promise<void>;
  screenShareNeedsVideoElement(): boolean;

  /** Puts a participant's video into a container element; returns a cleanup */
  attachVideo(participantId: number, container: HTMLElement): Promise<() => void>;
  attachShare(participantId: number, container: HTMLElement): Promise<() => void>;

  participants(): Participant[];
  me(): Participant | null;
  isHost(): boolean;
  muteParticipant(id: number): Promise<void>;
  removeParticipant(id: number): Promise<void>;
  sendChat(text: string): Promise<void>;

  /** Hand the host role to someone else. */
  makeHost(participantId: number): Promise<void>;

  breakouts: {
    supported(): boolean;
    /** Only the one main host can run breakout rooms. */
    canManage(): boolean;
    /** Rename a room. Only before the rooms are opened. */
    rename(roomId: string, name: string): Promise<void>;
    state(): BreakoutState;
    rooms(): BreakoutRoom[];
    current(): { id: string; name: string } | null;
    create(count: number, assign: "auto" | "manual"): Promise<BreakoutRoom[]>;
    assign(participantId: number, roomId: string): Promise<void>;
    open(opts: { minutes?: number; autoReturn?: boolean }): Promise<void>;
    closeAll(): Promise<void>;
    broadcast(text: string): Promise<void>;
    join(roomId: string): Promise<void>;
    leave(): Promise<void>;
    askForHelp(): Promise<void>;
  };

  on<K extends keyof VideoEvents>(event: K, cb: VideoEvents[K]): () => void;
  destroy(): void;
}
