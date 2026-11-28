import { describe, expect, it } from "vitest";
import { isEmailAllowed, parseAllowedEmails } from "./allowlist";

describe("allowlist", () => {
  it("memecah, merapikan, dan menurunkan huruf", () => {
    expect(parseAllowedEmails(" A@x.com, b@X.com ,,")).toEqual(["a@x.com", "b@x.com"]);
  });
  it("kosong atau undefined berarti tidak ada yang boleh", () => {
    expect(parseAllowedEmails(undefined)).toEqual([]);
    expect(isEmailAllowed("a@x.com", parseAllowedEmails(""))).toBe(false);
  });
  it("mencocokkan tanpa peduli huruf besar", () => {
    const list = parseAllowedEmails("me@example.com");
    expect(isEmailAllowed("ME@Example.com", list)).toBe(true);
    expect(isEmailAllowed("other@example.com", list)).toBe(false);
    expect(isEmailAllowed("me@example.com.evil.test", list)).toBe(false);
    expect(isEmailAllowed(null, list)).toBe(false);
  });
});
