import { expect, test } from "@playwright/test";
import { E2E_MEO_ADMIN, E2E_MDRRMO_ADMIN, E2E_SYSTEM_ADMIN } from "./test-credentials";
import { loginAdmin as loginAs, settleAdminPage } from "./helpers";

test.setTimeout(60_000);

test("system admin sees the Admin Management link and can open the page", async ({ page }) => {
  await loginAs(page, E2E_SYSTEM_ADMIN);
  const nav = page.getByRole("navigation", { name: "Admin" });
  const link = nav.getByRole("link", { name: "Admin Management" });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/admin\/admins$/);
  await expect(page.getByRole("heading", { name: "Admin Management" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add Admin" })).toBeVisible();
});

for (const [name, account] of [["MEO", E2E_MEO_ADMIN], ["MDRRMO", E2E_MDRRMO_ADMIN]] as const) {
  test(`${name} office admin does not see the Admin Management link`, async ({ page }) => {
    await loginAs(page, account);
    const nav = page.getByRole("navigation", { name: "Admin" });
    await expect(nav.getByRole("link", { name: "Admin Management" })).toHaveCount(0);
  });

  test(`${name} office admin gets forbidden behavior visiting /admin/admins directly`, async ({ page }) => {
    await loginAs(page, account);
    await page.goto("/admin/admins");
    await expect(page.getByRole("heading", { name: "Admin Management" })).toHaveCount(0);
    await expect(page.getByText(/this page could not be found/i)).toBeVisible();
  });

  test(`${name} office admin's API calls to admin-management endpoints are rejected server-side`, async ({ page, request }) => {
    await loginAs(page, account);
    const cookies = await page.context().cookies();
    const sessionCookie = cookies.find((c) => c.name === "ac_admin_session");
    const headers: Record<string, string> = sessionCookie ? { cookie: `${sessionCookie.name}=${sessionCookie.value}` } : {};

    const list = await request.get("/api/admin/admins", { headers });
    expect(list.status()).toBe(403);

    const create = await request.post("/api/admin/admins", {
      headers,
      data: { firstName: "X", lastName: "Y", email: `blocked-${Date.now()}@example.com`, password: "longenoughpassword", accountType: "PERSONNEL", isFocal: false, office: "MEO" },
    });
    expect(create.status()).toBe(403);
  });
}

test("system admin creates staff, separate fields enforce the combinations, and office edits end old sessions", async ({ page, browser }) => {
  await loginAs(page, E2E_SYSTEM_ADMIN);
  await page.goto("/admin/admins");

  const email = `e2e-created-${Date.now()}@porac.gov.ph`;
  await page.getByRole("button", { name: "Add Admin" }).click();
  const dialog = page.getByRole("dialog", { name: "Add administrator account" });
  await expect(dialog).toBeVisible();
  // IAN-29: the new account's fields start empty and are marked as a new
  // credential, so the signed-in admin's saved login never fills them.
  await expect(dialog.getByLabel("Email")).toHaveValue("");
  await expect(dialog.getByLabel("Email")).toHaveAttribute("autocomplete", "off");
  await expect(dialog.getByLabel("Temporary password")).toHaveValue("");
  await expect(dialog.getByLabel("Temporary password")).toHaveAttribute("autocomplete", "new-password");

  await dialog.getByLabel("First name").fill("Created");
  await dialog.getByLabel("Last name").fill("ByTest");
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByLabel("Temporary password").fill("longenoughpassword");
  await dialog.getByLabel("Account type").click();
  await expect(page.getByRole("option")).toHaveText(["Personnel", "System Administrator"]);
  await page.getByRole("option", { name: "Personnel", exact: true }).click();
  await dialog.getByLabel("Office").click();
  await page.getByRole("option", { name: "MDRRMO", exact: true }).click();

  const focal = dialog.getByRole("checkbox", { name: "Focal responsibility" });
  await expect(focal).toBeEnabled();
  await focal.check();
  await dialog.getByLabel("Office", { exact: true }).click();
  await page.getByRole("option", { name: "MEO", exact: true }).click();
  await expect(focal).not.toBeChecked();
  await expect(focal).toBeDisabled();
  await dialog.getByLabel("Account type", { exact: true }).click();
  await page.getByRole("option", { name: "System Administrator", exact: true }).click();
  await expect(dialog.getByLabel("Office", { exact: true })).toBeDisabled();
  await expect(dialog.getByLabel("Office", { exact: true })).not.toContainText("MEO");
  await expect(focal).toBeDisabled();
  await dialog.getByLabel("Account type", { exact: true }).click();
  await page.getByRole("option", { name: "Personnel", exact: true }).click();
  await expect(dialog.getByLabel("Office", { exact: true })).toBeEnabled();
  await dialog.getByRole("button", { name: "Create admin" }).click();
  await expect(dialog).toHaveCount(0);
  // Both the desktop table and the mobile card list render in the DOM
  // (toggled by CSS breakpoint, not conditional rendering) — scope to the
  // first match rather than asserting a single element exists.
  await expect(page.getByText(email).first()).toBeVisible();
  await expect(page.getByText("Created ByTest").first()).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: email });
  const staffContext = await browser.newContext();
  try {
    const staffPage = await staffContext.newPage();
    await loginAs(staffPage, { email, password: "longenoughpassword" });
    const oldCookie = (await staffContext.cookies()).find((c) => c.name === "ac_admin_session")!;
    const headers = { cookie: oldCookie.name + "=" + oldCookie.value };
    expect((await page.request.get("/api/admin/tickets", { headers })).status()).toBe(200);
    await row.getByRole("button", { name: /^Actions for / }).click();
    await page.getByRole("menuitem", { name: "Edit account" }).click();
    const edit = page.getByRole("dialog", { name: "Edit Created ByTest", exact: true });
    const editFocal = edit.getByRole("checkbox", { name: "Focal responsibility" });
    const save = edit.getByRole("button", { name: "Save", exact: true });
    await expect(save).toBeDisabled();
    await edit.getByLabel("Office", { exact: true }).click();
    await page.getByRole("option", { name: "MDRRMO", exact: true }).click();
    await expect(editFocal).toBeEnabled();
    const saved = page.waitForResponse((res) => res.request().method() === "PATCH" && /\/api\/admin\/admins\/\d+$/.test(res.url()));
    await save.click();
    expect((await saved).status()).toBe(200);
    await expect(edit).toHaveCount(0);
    await expect(row.getByRole("cell", { name: "MDRRMO", exact: true })).toBeVisible();
    expect((await page.request.get("/api/admin/tickets", { headers })).status()).toBe(401);
    // Reopening starts from the saved values, so there is nothing to save yet.
    await row.getByRole("button", { name: /^Actions for / }).click();
    await page.getByRole("menuitem", { name: "Edit account" }).click();
    await expect(edit.getByLabel("Office", { exact: true })).toContainText("MDRRMO");
    await expect(save).toBeDisabled();
    await editFocal.check();
    await edit.getByLabel("Account type", { exact: true }).click();
    await page.getByRole("option", { name: "System Administrator", exact: true }).click();
    await expect(edit.getByLabel("Office", { exact: true })).toBeDisabled();
    await expect(editFocal).toBeDisabled();
    await expect(editFocal).not.toBeChecked();
  } finally {
    await staffContext.close();
  }
});

test("system admin cannot save an invalid account type/office combination through the edit endpoint", async ({ page, request }) => {
  await loginAs(page, E2E_SYSTEM_ADMIN);
  const cookies = await page.context().cookies();
  const sessionCookie = cookies.find((c) => c.name === "ac_admin_session");
  const headers: Record<string, string> = sessionCookie
    ? { cookie: `${sessionCookie.name}=${sessionCookie.value}`, "content-type": "application/json" }
    : { "content-type": "application/json" };

  const list = await request.get("/api/admin/admins", { headers });
  const admins = (await list.json()) as Array<{ id: number; account_type: string }>;
  const officeAdmin = admins.find((a) => a.account_type !== "SYSTEM_ADMIN");
  expect(officeAdmin).toBeTruthy();

  const invalid = await request.patch(`/api/admin/admins/${officeAdmin!.id}`, {
    headers,
    data: { accountType: "SYSTEM_ADMIN", isFocal: false, office: "MEO" },
  });
  expect(invalid.status()).toBe(400);
});

test("system admin sees account status and can deactivate then reactivate an office admin", async ({ page }) => {
  await loginAs(page, E2E_SYSTEM_ADMIN);
  await page.goto("/admin/admins");

  // Create a throwaway admin rather than touching a shared seeded account —
  // deactivating meo@porac.gov.ph/mdrrmo@porac.gov.ph would break every
  // other spec that logs in as them under --workers=1.
  const email = `e2e-deactivate-${Date.now()}@porac.gov.ph`;
  await page.getByRole("button", { name: "Add Admin" }).click();
  const createDialog = page.getByRole("dialog", { name: "Add administrator account" });
  await createDialog.getByLabel("First name").fill("Toggle");
  await createDialog.getByLabel("Last name").fill("Target");
  await createDialog.getByLabel("Email").fill(email);
  await createDialog.getByLabel("Temporary password").fill("longenoughpassword");
  await createDialog.getByRole("button", { name: "Create admin" }).click();
  await expect(createDialog).toHaveCount(0);

  const row = page.getByRole("row").filter({ hasText: email });
  await expect(row.getByText("Active")).toBeVisible();

  await row.getByRole("button", { name: /^Actions for / }).click();
  await page.getByRole("menuitem", { name: "Deactivate account" }).click();
  const deactivateDialog = page.getByRole("dialog", { name: /Deactivate Toggle Target/ });
  await expect(deactivateDialog).toBeVisible();
  await deactivateDialog.getByRole("checkbox").check();
  await deactivateDialog.getByRole("button", { name: "Deactivate" }).click();
  await expect(deactivateDialog).toHaveCount(0);
  await expect(row.getByText("Deactivated")).toBeVisible();

  await row.getByRole("button", { name: /^Actions for / }).click();
  await page.getByRole("menuitem", { name: "Reactivate account" }).click();
  const reactivateDialog = page.getByRole("dialog", { name: /Reactivate Toggle Target/ });
  await reactivateDialog.getByRole("button", { name: "Reactivate" }).click();
  await expect(reactivateDialog).toHaveCount(0);
  await expect(row.getByText("Active")).toBeVisible();
});

test("search, account and status filters narrow the staff table and reset", async ({ page }) => {
  await loginAs(page, E2E_SYSTEM_ADMIN);
  await page.goto("/admin/admins");
  await settleAdminPage(page, page.getByRole("heading", { name: "Admin Management" }));
  const row = (email: string) => page.getByRole("row").filter({ hasText: email });

  await page.getByLabel("Search staff").fill(E2E_MEO_ADMIN.email);
  await expect(row(E2E_MEO_ADMIN.email)).toBeVisible();
  await expect(row(E2E_MDRRMO_ADMIN.email)).toHaveCount(0);
  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByLabel("Filter by status").click();
  await page.getByRole("option", { name: "Deactivated", exact: true }).click();
  await expect(page.getByRole("table").getByText("No accounts match")).toBeVisible();

  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Reset filters" }).click();
  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByLabel("Filter by account").click();
  await page.getByRole("option", { name: "MDRRMO Personnel", exact: true }).click();
  await expect(row(E2E_MDRRMO_ADMIN.email)).toBeVisible();
  await expect(row(E2E_MEO_ADMIN.email)).toHaveCount(0);
  await expect(row(E2E_SYSTEM_ADMIN.email)).toHaveCount(0);
});

test("office admins cannot deactivate/reactivate anyone (server-side rejection)", async ({ page, request }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  const cookies = await page.context().cookies();
  const sessionCookie = cookies.find((c) => c.name === "ac_admin_session");
  const headers: Record<string, string> = sessionCookie ? { cookie: `${sessionCookie.name}=${sessionCookie.value}` } : {};

  const deactivate = await request.post(`/api/admin/admins/1/deactivate`, { headers });
  expect(deactivate.status()).toBe(403);
  const reactivate = await request.post(`/api/admin/admins/1/reactivate`, { headers });
  expect(reactivate.status()).toBe(403);
});

test("deactivated admin cannot log in or access admin pages", async ({ page, request }) => {
  await loginAs(page, E2E_SYSTEM_ADMIN);
  await page.goto("/admin/admins");

  const email = `e2e-locked-out-${Date.now()}@porac.gov.ph`;
  const password = "longenoughpassword";
  await page.getByRole("button", { name: "Add Admin" }).click();
  const createDialog = page.getByRole("dialog", { name: "Add administrator account" });
  await createDialog.getByLabel("First name").fill("Locked");
  await createDialog.getByLabel("Last name").fill("Out");
  await createDialog.getByLabel("Email").fill(email);
  await createDialog.getByLabel("Temporary password").fill(password);
  await createDialog.getByRole("button", { name: "Create admin" }).click();
  await expect(createDialog).toHaveCount(0);

  const row = page.getByRole("row").filter({ hasText: email });
  await row.getByRole("button", { name: /^Actions for / }).click();
  await page.getByRole("menuitem", { name: "Deactivate account" }).click();
  const deactivateDialog = page.getByRole("dialog", { name: /Deactivate Locked Out/ });
  await deactivateDialog.getByRole("checkbox").check();
  await deactivateDialog.getByRole("button", { name: "Deactivate" }).click();
  await expect(deactivateDialog).toHaveCount(0);

  const login = await request.post("/api/admin/login", { data: { email, password } });
  expect(login.status()).toBe(401);
});

test("the last active System Administrator has disabled own-row controls and cannot deactivate themselves", async ({ page, request }) => {
  await loginAs(page, E2E_SYSTEM_ADMIN);
  const cookies = await page.context().cookies();
  const sessionCookie = cookies.find((c) => c.name === "ac_admin_session");
  const headers: Record<string, string> = sessionCookie ? { cookie: `${sessionCookie.name}=${sessionCookie.value}` } : {};

  const list = await request.get("/api/admin/admins", { headers });
  const admins = (await list.json()) as Array<{ id: number; account_type: string; is_active: boolean }>;
  const activeSystemAdmins = admins.filter((a) => a.account_type === "SYSTEM_ADMIN" && a.is_active);
  // The seeded demo data always has exactly one system_admin, so this
  // assertion documents the precondition the test relies on rather than
  // guessing which id to target.
  expect(activeSystemAdmins).toHaveLength(1);

  const deactivate = await request.post(`/api/admin/admins/${activeSystemAdmins[0].id}/deactivate`, { headers });
  expect(deactivate.status()).toBe(409);
  expect((await deactivate.json()).message).toBe("Cannot deactivate the last active System Administrator.");
  await page.goto("/admin/admins");
  await settleAdminPage(page, page.getByRole("heading", { name: "Admin Management" }));
  const row = page.getByRole("row").filter({ hasText: E2E_SYSTEM_ADMIN.email });
  // The account fields live in the Edit drawer, which cannot be opened for your own row.
  await expect(row.getByText("You", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: /^Actions for / }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Edit account" })).toBeDisabled();
  await expect(menu.getByRole("menuitem", { name: "Reset password" })).toHaveCount(0);
  await expect(menu.getByRole("menuitem", { name: "Change password" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Deactivate account" })).toBeDisabled();
  await expect(menu.getByText("Another System Administrator must change your own account", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  const edit = await request.patch("/api/admin/admins/" + activeSystemAdmins[0].id, {
    headers, data: { accountType: "PERSONNEL", office: "MEO", isFocal: false },
  });
  expect(edit.status()).toBe(403);
});
