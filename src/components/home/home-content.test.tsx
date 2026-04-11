import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { HomeContent } from "./home-content";

const mockUseAuth = jest.fn();

const mockReplace = jest.fn();
const mockSearchParamsGet = jest.fn((key: string): string | null => {
  void key;
  return null;
});

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: mockReplace,
    prefetch: jest.fn(),
  }),
  useSearchParams: () => ({
    get: mockSearchParamsGet,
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
    signInAsGuest: jest.fn().mockResolvedValue(undefined),
    signOut: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe("HomeContent", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearchParamsGet.mockReturnValue(null);
    mockUseAuth.mockReturnValue(authState());
  });

  it("shows kicked message and clears query when kicked=1", async () => {
    mockSearchParamsGet.mockImplementation((key: string) =>
      key === "kicked" ? "1" : null,
    );

    render(<HomeContent />);

    await waitFor(() => {
      expect(
        screen.getByText(/removed from the room by the host/i),
      ).toBeInTheDocument();
    });
    expect(mockReplace).toHaveBeenCalledWith("/", { scroll: false });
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

  it("shows Guest for anonymous users without a display name", () => {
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

  it("shows chosen display name for anonymous users", () => {
    mockUseAuth.mockReturnValue(
      authState({
        user: {
          uid: "anon-id-here",
          displayName: "River",
          email: null,
          isAnonymous: true,
        },
      }),
    );

    render(<HomeContent />);

    expect(screen.getByText("River")).toBeInTheDocument();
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

  it("collects display name then calls signInAsGuest", async () => {
    const signInAsGuest = jest.fn().mockResolvedValue(undefined);
    mockUseAuth.mockReturnValue(authState({ signInAsGuest }));

    render(<HomeContent />);

    fireEvent.click(screen.getByRole("button", { name: /continue as guest/i }));

    const input = screen.getByLabelText(/display name/i);
    fireEvent.change(input, { target: { value: "River" } });
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));

    await waitFor(() => {
      expect(signInAsGuest).toHaveBeenCalledWith("River");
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
