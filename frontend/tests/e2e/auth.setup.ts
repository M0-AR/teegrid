import { test as setup, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const authFile = path.join("playwright", ".auth", "owner.json");
const apiURL = process.env.PLAYWRIGHT_API_URL ?? "http://localhost:4000";

setup("authenticate as the club owner", async ({ request }) => {
  fs.mkdirSync(path.dirname(authFile), { recursive: true });

  const response = await request.post(`${apiURL}/api/auth/login`, {
    data: {
      slug: "riyadh-golf-club",
      email: "owner@riyadhgolf.sa",
      password: "TeeGrid!2026",
    },
  });

  if (!response.ok()) {
    throw new Error(`Login failed (${response.status()}): ${await response.text()}`);
  }

  const session = await response.json();
  expect(session.user.email).toBe("owner@riyadhgolf.sa");
  expect(session.user.role).toBe("owner");
  expect(session.tenant.slug).toBe("riyadh-golf-club");

  await request.storageState({ path: authFile });
});
