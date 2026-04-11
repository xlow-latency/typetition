"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { auth } from "@/lib/firebase";

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  /** Temporary label used while an anonymous profile update propagates. */
  pendingGuestName: string | null;
  signInWithGoogle: () => Promise<void>;
  /** Anonymous sign-in; sets Firebase `displayName` for room labels. */
  signInAsGuest: (displayName: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingGuestName, setPendingGuestName] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (next) => {
      setUser(next);
      if (next?.displayName) {
        setPendingGuestName(null);
      }
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
  }, []);

  const signInAsGuest = useCallback(async (displayName: string) => {
    const trimmed = displayName.trim();
    if (!trimmed) {
      throw new Error("Enter a display name.");
    }
    setPendingGuestName(trimmed);
    const cred = await signInAnonymously(auth);
    await updateProfile(cred.user, { displayName: trimmed });
    const current = auth.currentUser;
    if (current?.uid === cred.user.uid && current.displayName !== trimmed) {
      await current.reload();
    }
    setPendingGuestName(null);
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      pendingGuestName,
      signInWithGoogle,
      signInAsGuest,
      signOut,
    }),
    [user, loading, pendingGuestName, signInWithGoogle, signInAsGuest, signOut],
  );

  return (
    <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
