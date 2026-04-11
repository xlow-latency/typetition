import type { User } from "firebase/auth";
import { userLabel } from "./profile-label";

function mockUser(partial: Partial<User> & Pick<User, "uid">): User {
  return partial as User;
}

describe("userLabel", () => {
  it("prefers displayName", () => {
    expect(
      userLabel(
        mockUser({
          uid: "1",
          displayName: "Ada",
          email: "a@x.com",
          isAnonymous: false,
        }),
      ),
    ).toBe("Ada");
  });

  it("uses email when no display name", () => {
    expect(
      userLabel(
        mockUser({
          uid: "1",
          displayName: null,
          email: "a@x.com",
          isAnonymous: false,
        }),
      ),
    ).toBe("a@x.com");
  });

  it("returns Guest for anonymous users without a display name", () => {
    expect(
      userLabel(
        mockUser({
          uid: "1",
          displayName: null,
          isAnonymous: true,
        }),
      ),
    ).toBe("Guest");
  });

  it("uses display name for anonymous users when set", () => {
    expect(
      userLabel(
        mockUser({
          uid: "1",
          displayName: "River",
          isAnonymous: true,
        }),
      ),
    ).toBe("River");
  });
});
