import { describe, expect, it } from "vitest";
import { hrefFor, parseRoute } from "../lib/router";

describe("#/lab route (adult accuracy-test tool, reachable only by its address)", () => {
  it("opens the lab screen directly from #/lab", () => {
    expect(parseRoute("#/lab")).toBe("lab");
    expect(parseRoute("#lab")).toBe("lab");
    expect(hrefFor("lab")).toBe("#/lab");
  });

  it("leaves the existing routes as they were", () => {
    expect(parseRoute("")).toBe("welcome");
    expect(parseRoute("#/labx")).toBe("home");
  });
});
