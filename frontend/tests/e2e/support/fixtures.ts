import { test as base, expect } from "@playwright/test";

type RuntimeGuard = {
  runtimeErrors: string[];
};

export const test = base.extend<RuntimeGuard>({
  runtimeErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];

      page.on("pageerror", (error) => {
        errors.push(`pageerror: ${error.message}`);
      });

      page.on("response", (response) => {
        if (response.status() >= 500) {
          errors.push(
            `${response.status()} ${response.request().method()} ${response.url()}`,
          );
        }
      });

      await use(errors);

      expect(errors, "uncaught page errors or 5xx responses").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
