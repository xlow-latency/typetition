import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ThemeProvider } from "next-themes";
import { HomeContent } from "./home-content";

const mockUseAuth = jest.fn();
const mockReplace = jest.fn();
const mockSearchParamsGet: jest.MockedFunction<
  (key: string) => string | null
> = jest.fn().mockReturnValue(null);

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

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: jest.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    addListener: jest.fn(),
    removeListener: jest.fn(),
    dispatchEvent: jest.fn(),
  })),
});

function authState(overrides: Record<string, unknown> = {}) {
  return {
    user: null,
    loading: false,
    pendingGuestName: null,
    signInWithGoogle: jest.fn().mockResolvedValue(undefined),
    signInAsGuest: jest.fn().mockResolvedValue(undefined),
    signOut: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function renderHome() {
  return render(
    <ThemeProvider attribute="class">
      <HomeContent />
    </ThemeProvider>,
  );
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

    renderHome();

    await waitFor(() => {
      expect(
        screen.getByText(/removed from the room by the host/i),
      ).toBeInTheDocument();
    });
    expect(mockReplace).toHaveBeenCalledWith("/", { scroll: false });
  });

  it("shows loading copy while session is resolving", () => {
    mockUseAuth.mockReturnValue(authState({ loading: true }));

    renderHome();

    expect(screen.getByText(/checking session/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /continue with google/i }),
    ).not.toBeInTheDocument();
  });

  it("shows sign-in actions when signed out", () => {
    renderHome();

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

    renderHome();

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

    renderHome();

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

    renderHome();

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

    renderHome();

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

    renderHome();

    expect(screen.getByText("abcdefgh…")).toBeInTheDocument();
  });

  it("calls signInWithGoogle when the Google button is clicked", async () => {
    const signInWithGoogle = jest.fn().mockResolvedValue(undefined);
    mockUseAuth.mockReturnValue(authState({ signInWithGoogle }));

    renderHome();

    fireEvent.click(screen.getByRole("button", { name: /continue with google/i }));

    await waitFor(() => {
      expect(signInWithGoogle).toHaveBeenCalledTimes(1);
    });
  });

  it("collects display name then calls signInAsGuest", async () => {
    const signInAsGuest = jest.fn().mockResolvedValue(undefined);
    mockUseAuth.mockReturnValue(authState({ signInAsGuest }));

    renderHome();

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

    renderHome();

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

    renderHome();

    fireEvent.click(screen.getByRole("button", { name: /continue with google/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("popup blocked");
    });
  });
});
