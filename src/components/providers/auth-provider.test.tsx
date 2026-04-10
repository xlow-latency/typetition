import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import { AuthProvider, useAuth } from "./auth-provider";

jest.mock("@/lib/firebase", () => ({
  auth: {},
}));

jest.mock("firebase/auth", () => ({
  GoogleAuthProvider: jest.fn(function MockGoogleAuthProvider() {
    return {};
  }),
  onAuthStateChanged: jest.fn(
    (_auth: unknown, cb: (user: unknown) => void) => {
      cb(null);
      return jest.fn();
    },
  ),
  signInWithPopup: jest.fn(() => Promise.resolve()),
  signInAnonymously: jest.fn(() => Promise.resolve()),
  signOut: jest.fn(() => Promise.resolve()),
}));

const mockOnAuthStateChanged = onAuthStateChanged as jest.Mock;
const mockSignInWithPopup = signInWithPopup as jest.Mock;
const mockSignInAnonymously = signInAnonymously as jest.Mock;
const mockSignOut = signOut as jest.Mock;

function Harness() {
  const { user, loading, signInWithGoogle, signInAnonymously: anon, signOut: out } =
    useAuth();

  if (loading) {
    return <div>loading</div>;
  }

  return (
    <div>
      <span data-testid="uid">{user?.uid ?? "none"}</span>
      <button type="button" onClick={() => void signInWithGoogle()}>
        google
      </button>
      <button type="button" onClick={() => void anon()}>
        anon
      </button>
      <button type="button" onClick={() => void out()}>
        out
      </button>
    </div>
  );
}

function OutsideProvider() {
  useAuth();
  return null;
}

describe("AuthProvider", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockOnAuthStateChanged.mockImplementation(
      (_auth: unknown, cb: (user: unknown) => void) => {
        cb(null);
        return jest.fn();
      },
    );
  });

  it("subscribes to auth state on mount", () => {
    render(
      <AuthProvider>
        <Harness />
      </AuthProvider>,
    );

    expect(mockOnAuthStateChanged).toHaveBeenCalledTimes(1);
  });

  it("exposes sign-in helpers that call Firebase auth", async () => {
    render(
      <AuthProvider>
        <Harness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.queryByText("loading")).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "google" }));
    await waitFor(() => {
      expect(mockSignInWithPopup).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(screen.getByRole("button", { name: "anon" }));
    await waitFor(() => {
      expect(mockSignInAnonymously).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(screen.getByRole("button", { name: "out" }));
    await waitFor(() => {
      expect(mockSignOut).toHaveBeenCalledTimes(1);
    });
  });

  it("throws when useAuth is used outside AuthProvider", () => {
    expect(() => render(<OutsideProvider />)).toThrow(
      "useAuth must be used within AuthProvider",
    );
  });
});
