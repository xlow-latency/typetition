import type { User } from "firebase/auth";

export function userLabel(user: User): string {
  if (user.displayName) return user.displayName;
  if (user.email) return user.email;
  if (user.isAnonymous) return "Guest";
  return `${user.uid.slice(0, 8)}…`;
}
