import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { HomeContent } from "./home-content";

const mockUseAuth = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    prefetch: jest.fn(),
  }),
}));

jest.mock("@/lib/rooms/room-service", () => ({
  createRoom: jest.fn(() => Promise.resolve({ code: "TEST1234" })),
}));

jest.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => mockUseAuth(),
}));

function authState(overrides: Record<string, unknown> = {}) {
  return {
    user: null,
    loading: false,
    signInWithGoogle: jest.fn().mockResolvedValue(undefined),
    signInAnonymously: jest.fn().mockResolvedValue(undefined),
    signOut: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe("HomeContent", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseAuth.mockReturnValue(authState());
  });

  it("shows loading copy while session is resolving", () => {
    mockUseAuth.mockReturnValue(authState({ loading: true }));

    render(<HomeContent />);

    expect(screen.getByText(/checking session/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /continue with google/i }),
    ).not.toBeInTheDocument();
  });

  it("shows sign-in actions when signed out", () => {
    render(<HomeContent />);

    expect(
      screen.getByRole("button", { name: /continue with google/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /continue as guest/i }),
    ).toBeInTheDocument();
  });

  it("shows display name when present", () => {
    mockUseAuth.mockReturnValue(
      authState({
        user: {
          uid: "u1",
          displayName: "Ada",
          email: null,
          isAnonymous: false,
        },
      }),
    );

    render(<HomeContent />);

    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /sign out/i })).toBeInTheDocument();
  });

  it("shows email when there is no display name", () => {
    mockUseAuth.mockReturnValue(
      authState({
        user: {
          uid: "u1",
          displayName: null,
          email: "ada@example.com",
          isAnonymous: false,
        },
      }),
    );

    render(<HomeContent />);

    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
  });

  it("shows Guest for anonymous users", () => {
    mockUseAuth.mockReturnValue(
      authState({
        user: {
          uid: "anon-id-here",
          displayName: null,
          email: null,
          isAnonymous: true,
        },
      }),
    );

    render(<HomeContent />);

    expect(screen.getByText("Guest")).toBeInTheDocument();
  });

  it("truncates uid when no name or email", () => {
    mockUseAuth.mockReturnValue(
      authState({
        user: {
          uid: "abcdefghijklmnop",
          displayName: null,
          email: null,
          isAnonymous: false,
        },
      }),
    );

    render(<HomeContent />);

    expect(screen.getByText("abcdefgh…")).toBeInTheDocument();
  });

  it("calls signInWithGoogle when the Google button is clicked", async () => {
    const signInWithGoogle = jest.fn().mockResolvedValue(undefined);
    mockUseAuth.mockReturnValue(authState({ signInWithGoogle }));

    render(<HomeContent />);

    fireEvent.click(screen.getByRole("button", { name: /continue with google/i }));

    await waitFor(() => {
      expect(signInWithGoogle).toHaveBeenCalledTimes(1);
    });
  });

  it("calls signInAnonymously when guest is clicked", async () => {
    const signInAnonymously = jest.fn().mockResolvedValue(undefined);
    mockUseAuth.mockReturnValue(authState({ signInAnonymously }));

    render(<HomeContent />);

    fireEvent.click(screen.getByRole("button", { name: /continue as guest/i }));

    await waitFor(() => {
      expect(signInAnonymously).toHaveBeenCalledTimes(1);
    });
  });

  it("calls signOut when signed in", async () => {
    const signOut = jest.fn().mockResolvedValue(undefined);
    mockUseAuth.mockReturnValue(
      authState({
        signOut,
        user: {
          uid: "u1",
          displayName: "Ada",
          email: null,
          isAnonymous: false,
        },
      }),
    );

    render(<HomeContent />);

    fireEvent.click(screen.getByRole("button", { name: /sign out/i }));

    await waitFor(() => {
      expect(signOut).toHaveBeenCalledTimes(1);
    });
  });

  it("shows an error message when sign-in fails", async () => {
    const signInWithGoogle = jest
      .fn()
      .mockRejectedValue(new Error("popup blocked"));
    mockUseAuth.mockReturnValue(authState({ signInWithGoogle }));

    render(<HomeContent />);

    fireEvent.click(screen.getByRole("button", { name: /continue with google/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("popup blocked");
    });
  });
});
