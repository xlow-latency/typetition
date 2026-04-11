import type { Timestamp } from "firebase/firestore";

export type RoomStatus = "lobby" | "countdown" | "active" | "done";

export type RoomDocument = {
  code: string;
  hostId: string;
  status: RoomStatus;
  createdAt: Timestamp;
};

export type MemberDocument = {
  label: string;
  joinedAt: Timestamp;
};
