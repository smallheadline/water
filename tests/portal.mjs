// Local-only production browser tests. No Supabase credentials or remote accounts.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium, expect } from "@playwright/test";
import sharp from "sharp";
let stored = false,
  received = false,
  uploadAttempts = 0;
const sample = await sharp({
  create: { width: 30, height: 20, channels: 3, background: "blue" },
})
  .withMetadata()
  .jpeg()
  .toBuffer();
const key = "sb_publishable_local_fixture";
const secret = "sb_secret_" + crypto.randomUUID();
let ticket,
  expectedBytes = 0,
  sealed = false;
let limited = false;
let publicFixture = false;
const inspectionID = crypto.randomUUID(),
  locationID = crypto.randomUUID();
const photoURL = "/api/admin/evidence/" + inspectionID + "/1";
const inspection = {
  id: inspectionID,
  kind: "fountain",
  name: "TEST ONLY",
  address: "Isolated test",
  status: "pending",
  operational_status: "working",
  latitude: 0.0001,
  longitude: 0.0001,
  measured_latitude: 0,
  measured_longitude: 0,
  measured_accuracy_m: 7.5,
  measured_at: new Date().toISOString(),
  photo_count: 1,
  potable_water_confirmed: true,
  free_without_purchase: true,
  created_at: new Date().toISOString(),
};
const intakeToken =
  crypto.randomUUID().replaceAll("-", "") +
  crypto.randomUUID().replaceAll("-", "");
const invitationKey = "sb_secret_fixture_" + crypto.randomUUID();
const applicant = {
  id: crypto.randomUUID(),
  preferred: "Sample",
  email: "sample@example.invalid",
  area: "Fort Smith",
  state: "approved",
  created: new Date().toISOString(),
  attempts: 0,
  history: [],
};
const signupLanguages = [],
  loginLanguages = [],
  inviteLanguages = [],
  recoveryLanguages = [];
let applicationLanguage, resendLanguage;
let sent = 0,
  delivered = false,
  applied = false,
  trained = false,
  eligible = false;
const communityKey = "sb_secret_fixture_" + crypto.randomUUID();
let grant,
  signup = false,
  resend = false,
  openTraining = false,
  portrait,
  visibleImage = false;
const photoId = crypto.randomUUID();
let redeemed = false;
let adminReads = 0,
  adminWrites = 0;
const profile = {
  id: crypto.randomUUID(),
  email_confirmed_at: new Date().toISOString(),
  user_metadata: { role: "admin" },
};
let role = "volunteer",
  active = "",
  publicReads = 0,
  logoutCalls = 0;
const mock = createServer(async (req, res) => {
  const send = (value, status = 200) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(value));
  };

  const bodyJSON = async () => {
    let body = "";
    for await (const chunk of req) body += chunk;
    return JSON.parse(body);
  };
  if (req.headers.apikey === communityKey) {
    if (
      req.url === "/storage/v1/object/profile-images/" + photoId + ".webp" &&
      req.method === "POST"
    ) {
      const blocks = [];
      for await (const b of req) blocks.push(b);
      portrait = Buffer.concat(blocks);
      return send({ Key: "private" });
    }
    if (req.url === "/rest/v1/rpc/commit_picture" && portrait) {
      const data = await bodyJSON();
      visibleImage =
        data.ticket === photoId &&
        data.owner_id === profile.id &&
        data.bytes === portrait.length &&
        /^[a-f0-9]{64}$/.test(data.content_hash);
      return send(null, visibleImage ? 200 : 400);
    }
    if (req.url === "/rest/v1/rpc/picture_cleanup") return send([]);
    if (
      req.url.endsWith("/profile-images/" + photoId + ".webp") &&
      visibleImage
    ) {
      res.writeHead(200, { "Content-Type": "image/webp" });
      return res.end(portrait);
    }
    return send({}, 403);
  }
  if (req.url === "/rest/v1/rpc/registration_attempt") {
    const args = await bodyJSON();
    if (
      args.intake_token !== intakeToken ||
      args.email_address !== applicant.email
    )
      return send(false);
    if (args.purpose_name === "signup" && args.agreed) grant = args.grant_id;
    return send(true);
  }
  if (req.url.startsWith("/auth/v1/signup")) {
    const data = await bodyJSON();
    signup = !!grant && data.data.registration === grant;
    if (signup) {
      profile.user_metadata.language = data.data.language;
      signupLanguages.push(data.data.language);
    }
    return send(profile);
  }
  if (req.url.startsWith("/auth/v1/resend")) {
    const body = await bodyJSON();
    resend = body.type === "signup" && !body.data;
    resendLanguage = profile.user_metadata.language;
    return send({});
  }
  const privileged = req.headers.apikey === secret;
  if (req.headers.apikey === invitationKey) {
    if (req.url.startsWith("/auth/v1/invite") && role === "admin") {
      const mail = await bodyJSON();
      if (
        mail.email !== applicant.email ||
        Object.keys(mail.data).join() !== "language"
      )
        return send({}, 400);
      inviteLanguages.push(mail.data.language);
      sent++;
      return send(profile);
    }
    if (req.url === "/rest/v1/rpc/invitation_ready")
      return send(role === "admin");
    if (req.url === "/rest/v1/rpc/invitation_result") {
      let body = "";
      for await (const part of req) body += part;
      delivered = JSON.parse(body).delivered_to === profile.id;
      return send(delivered);
    }
    return send({}, 403);
  }
  if (
    req.url === "/rest/v1/rpc/apply_volunteer" &&
    req.headers.apikey === key
  ) {
    let body = "";
    for await (const part of req) body += part;
    const args = JSON.parse(body);
    applicationLanguage = args.p.language;
    applied =
      args.p.email === applicant.email &&
      args.intake_token === intakeToken &&
      !!args.ticket;
    return send(null);
  }
  if (req.headers.apikey !== key && !privileged) return send({}, 401);
  if (privileged) {
    if (
      req.method === "GET" &&
      req.url ===
        "/storage/v1/object/field-evidence/" +
          profile.id +
          "/" +
          ticket +
          ".jpg"
    ) {
      adminReads++;
      res.writeHead(200, { "Content-Type": "image/jpeg" });
      return res.end(sample);
    }
    if (req.url.startsWith("/rest/v1/rpc/")) {
      let body = "";
      for await (const chunk of req) body += chunk;
      const args = JSON.parse(body);
      if (!role || args.p_actor !== profile.id || args.p_id !== ticket)
        return send({}, 403);
      if (req.url.endsWith("/reserve_field_photo")) {
        expectedBytes = args.p_bytes;
        return send(profile.id + "/" + ticket + ".jpg");
      }
      if (
        req.url.endsWith("/seal_inspection_photo") &&
        stored &&
        /^[a-f0-9]{64}$/.test(args.p_digest)
      ) {
        sealed = true;
        return send(true);
      }
    }
    if (
      req.url !==
      "/storage/v1/object/field-evidence/" + profile.id + "/" + ticket + ".jpg"
    )
      return send({}, 403);
    uploadAttempts++;
    if (uploadAttempts === 1)
      return send({ message: "simulated failure" }, 400);
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    const meta = await sharp(bytes).metadata();
    stored =
      !!role &&
      expectedBytes === bytes.length &&
      !meta.exif &&
      meta.format === "jpeg" &&
      req.headers["x-upsert"] === "false";
    return send({ Key: "private" });
  }
  if (
    req.url.startsWith("/rest/v1/water_locations") ||
    req.url.startsWith("/rest/v1/rpc/water_infrastructure_v2")
  ) {
    const fields =
      new URL(req.url, "http://localhost").searchParams
        .get("select")
        ?.split(",") ?? [];
    if (
      fields.some((name) =>
        [
          "verified_by",
          "photo_paths",
          "admin_actor",
          "admin_notes",
          "geographic_review",
        ].includes(name),
      )
    )
      return send({ code: "42501", message: "Denied" }, 403);
    if (
      req.headers.authorization &&
      req.headers.authorization !== "Bearer " + key
    )
      return send({}, 403);
    publicReads++;
    if (publicFixture === "transition") {
      if (new URL(req.url, "http://localhost").searchParams.has("id"))
        return send([]);
      const site = {
        kind: "fountain",
        field_verified: true,
        free_without_purchase: true,
        latitude: 0,
        longitude: 0,
        operational_status: "working",
        potable_water_confirmed: true,
        verified_at: inspection.created_at,
        reinspection_interval_days: 90,
        nonpotable: false,
        seasonal_confirmed: false,
        overdue: false,
        classification: "unconfirmed",
      };
      return send([
        { ...site, id: "1", classification: "available" },
        { ...site, id: "2", potable_water_confirmed: false },
        { ...site, id: "3", potable_water_confirmed: false, nonpotable: true },
        { ...site, id: "4", operational_status: "unknown" },
        { ...site, id: "5", overdue: true },
        { ...site, id: "6" }, // Server veto despite seemingly positive observations.
      ]);
    }
    if (publicFixture) {
      const filter = new URL(req.url, "http://localhost").searchParams.get(
        "id",
      );
      if (!filter || filter === "eq." + locationID)
        return send([
          {
            id: locationID,
            kind: "business",
            name: "Isolated <Test>",
            address: "Fixture address",
            access_instructions: "Fixture instructions",
            accessibility: "Test access",
            operating_hours: "Original text",
            operational_status: "broken",
            nonpotable: false,
            seasonal_confirmed: false,
            classification: "broken",
            overdue: false,
            latitude: 0,
            longitude: 0,
            gps_accuracy_m: 2,
            potable_water_confirmed: true,
            free_without_purchase: true,
            reinspection_interval_days: 90,
            verified_at: inspection.created_at,
            review_notes: "PRIVATE FIXTURE",
          },
        ]);
    }
    return send([]);
  }
  const unauthorized = () =>
    send({ message: "invalid", code: "invalid_credentials" }, 400);
  if (req.url === "/rest/v1/rpc/report_problem") {
    let body = "";
    for await (const part of req) body += part;
    const args = JSON.parse(body);
    if (
      args.p_site !== locationID ||
      args.p_issue !==
        (publicFixture ? "Water unavailable" : "Broken fountain") ||
      Object.keys(args).length !== 2
    )
      return send({}, 400);
    return send(null);
  }
  if (req.url === "/rest/v1/rpc/water_impact")
    return send({
      sources: 0,
      available: 0,
      working: 0,
      broken: 0,
      seasonal: 0,
      unknown: 0,
      overdue: 0,
      visits: 0,
      contributors: 0,
      fountains: 0,
      businesses: 0,
    });
  if (
    req.url.startsWith("/rest/v1/") &&
    req.headers.authorization !== "Bearer " + active
  )
    return send({ code: "42501", message: "Denied" }, 403);
  if (req.url.startsWith("/auth/v1/recover")) {
    const body = await bodyJSON();
    if (body.email !== applicant.email || body.data) return send({}, 400);
    recoveryLanguages.push(profile.user_metadata.language);
    return send({});
  }
  if (req.url === "/auth/v1/verify") {
    const otp = await bodyJSON();
    if (otp.type === "signup") {
      if (otp.token !== "876543" || !resend || !signup) return unauthorized();
      openTraining = true;
      role = null;
      return send({
        access_token: "fixture-password-token",
        refresh_token: crypto.randomUUID(),
        expires_in: 3600,
        token_type: "bearer",
        user: profile,
      });
    }
    if (redeemed) return unauthorized();
    redeemed = true;
    return send({
      access_token: "fixture-password-token",
      refresh_token: crypto.randomUUID(),
      expires_in: 3600,
      token_type: "bearer",
      user: profile,
    });
  }
  if (req.headers.authorization === "Bearer fixture-password-token") {
    if (req.url === "/auth/v1/user" && req.method === "PUT")
      return send(profile);
    if (req.url.startsWith("/auth/v1/logout")) return send({}, 204);
  }
  if (req.url.startsWith("/auth/v1/token?grant_type=password")) {
    let body = "";
    for await (const part of req) body += part;
    if (JSON.parse(body).password !== "local-test-only") return unauthorized();
    active = [
      "header",
      { sub: profile.id, exp: Math.floor(Date.now() / 1000) + 3600 },
      crypto.randomUUID(),
    ]
      .map((v) => Buffer.from(JSON.stringify(v)).toString("base64url"))
      .join(".");
    return send({
      access_token: active,
      refresh_token: crypto.randomUUID(),
      expires_in: 3600,
      token_type: "bearer",
      user: profile,
    });
  }
  if (!active || req.headers.authorization !== "Bearer " + active)
    return unauthorized();
  if (req.url === "/auth/v1/user" && req.method === "PUT") {
    const body = await bodyJSON();
    if (!body.data || Object.keys(body.data).join() !== "language")
      return send({}, 400);
    loginLanguages.push(body.data.language);
    profile.user_metadata.language = body.data.language;
    return send(profile);
  }
  if (req.url === "/auth/v1/user") return send(profile);
  if (req.url === "/rest/v1/rpc/registration_orientation")
    return send(openTraining ? "Walker" : null);
  if (req.url === "/rest/v1/rpc/finish_registration" && openTraining) {
    openTraining = false;
    role = "volunteer";
    return send(null);
  }
  if (req.url === "/rest/v1/rpc/my_qualification" && role)
    return send("provisional");
  if (req.url === "/rest/v1/rpc/reserve_picture" && role) return send(photoId);
  if (req.url === "/rest/v1/rpc/picture_visible" && role)
    return send(visibleImage && (await bodyJSON()).ticket === photoId);
  if (req.url === "/rest/v1/rpc/picture_action" && role) {
    visibleImage = false;
    return send(null);
  }
  if (req.url === "/rest/v1/rpc/picture_usage" && role === "admin")
    return send({
      capacity: 1024,
      current: 1,
      reserved: 2,
      bytes: 100,
      used: 4,
      backlog: 1,
    });
  if (req.url === "/rest/v1/rpc/management_records" && role === "admin") {
    const args = await bodyJSON();
    if (args.p_tab === "history" && args.p_member === profile.id)
      return send({
        handle: "Sample",
        total: 1,
        inspections: [
          { id: locationID, name: "History fixture", status: "pending" },
        ],
      });
    if (args.p_search === "absent") return send({ locations: [], total: 0 });
    return send({
      total: 21,
      reported: 0,
      users: [
        {
          handle: "Sample",
          id: profile.id,
          role: "volunteer",
          state: "active",
          provisional: true,
        },
      ],
      locations: [
        {
          id: locationID,
          name: "Isolated",
          address: "Test",
          status: "published",
          condition: "working",
          kind: "business",
          revision: 1,
        },
      ],
    });
  }
  if (req.url === "/rest/v1/rpc/username_rules" && role === "admin")
    return send([]);
  if (req.url === "/rest/v1/rpc/can_train") return send(eligible);
  if (req.url === "/rest/v1/rpc/complete_training" && eligible) {
    trained = true;
    role = "volunteer";
    eligible = false;
    return send(null);
  }
  if (req.url === "/rest/v1/rpc/month_results")
    return send({
      start: "2025-03-01",
      end: "2025-03-31",
      finalized: "2025-04-02T12:00:00Z",
      final_board: [{ handle: "FinalSample", units: 3, rank: 1 }],
      changed: true,
      board: [{ handle: "Fixture", units: 2, rank: 1 }],
    });
  if (req.url === "/rest/v1/rpc/routine_days") return send(21);
  if (req.url === "/rest/v1/rpc/service_records")
    return send([
      {
        id: applicant.id,
        handle: "=2+2",
        started: "2025-03-01T10:00:00",
        activity: "@sample",
        status: "approved",
        minutes: 30,
        credited: 30,
        comment: "PRIVATE COMMENT",
        description: "PRIVATE DESCRIPTION",
      },
    ]);
  if (req.url === "/rest/v1/rpc/recruitment" && role === "admin")
    return send({ applications: [applicant], members: [] });
  if (req.url === "/rest/v1/rpc/staff_decision" && role === "admin")
    return send({
      attempt: crypto.randomUUID(),
      email: applicant.email,
      existing: false,
      language: applicationLanguage,
    });
  if (req.url === "/rest/v1/rpc/volunteer_summary" && role)
    return send({
      username: "Isolated",
      picture: visibleImage ? photoId : null,
      avatar: "drop",
      chosen: true,
      listed: true,
      since: inspection.created_at,
      rank: 1,
      pending: 0,
      accepted: 1,
      rejected: 0,
      completed: 0,
      milestones: ["business"],
      history: [],
      board: [
        {
          username: "Isolated",
          me: true,
          avatar: "drop",
          rank: 1,
          units: 2,
          businesses: 1,
          fountains: 0,
          visits: 0,
        },
      ],
    });
  if (req.url === "/rest/v1/rpc/save_profile" && role) return send(null);
  if (req.url === "/rest/v1/rpc/admin_engagement" && role === "admin")
    return send({
      counts: {
        members: 0,
        ledger: 0,
        volunteers: 0,
        listed: 0,
        overdue: 0,
        reports: 0,
        schedule: 0,
      },
      members: [],
      ledger: [],
      reports: [],
      schedule: [],
      impact: {
        sources: 0,
        available: 0,
        working: 0,
        broken: 0,
        seasonal: 0,
        unknown: 0,
        overdue: 0,
        fountains: 0,
        businesses: 0,
        visits: 0,
        contributors: 0,
      },
    });
  if (req.url.startsWith("/rest/v1/rpc/admin_")) {
    if (role !== "admin") return send({}, 403);
    let body = "";
    for await (const c of req) body += c;
    const args = JSON.parse(body);
    if (req.url.endsWith("admin_dashboard"))
      return send({
        counts: {
          all: 1,
          pending: 1,
          accepted: 0,
          rejected: 0,
          published: 0,
          locations: 0,
          broken: 0,
          seasonal: 0,
          overdue: 0,
          suspended: 0,
        },
        items: [inspection],
      });
    if (req.url.endsWith("admin_photo"))
      return send(
        args.p_slot === 1 && args.p_id === inspectionID
          ? profile.id + "/" + ticket + ".jpg"
          : null,
      );
    if (req.url.endsWith("admin_detail"))
      return send(
        args.p_managed
          ? {
              ...inspection,
              id: locationID,
              revision: 1,
              is_public: true,
              status: "approved",
              history: [],
              source_inspection: inspectionID,
              reinspection_interval_days: 90,
            }
          : adminWrites
            ? {
                ...inspection,
                reinspection_of: locationID,
                target: {
                  revision: 1,
                  name: "TEST",
                  address: "TEST",
                  status: "approved",
                },
              }
            : {
                ...inspection,
                operational_status: "seasonal_unavailable",
                seasonal_basis: "suspected",
                potable_water_confirmed: false,
                free_without_purchase: false,
              },
      );
    if (
      req.url.endsWith("admin_review") &&
      args.p_input.confirmed &&
      args.p_input.method &&
      args.p_input.geography &&
      ((args.p_action === "approve" &&
        args.p_input.potability === "unknown" &&
        args.p_input.public_access &&
        args.p_input.access_evidence) ||
        (args.p_action === "reinspect" &&
          args.p_input.potable &&
          args.p_input.free &&
          args.p_input.fresh_photo &&
          args.p_input.operational_status === "working" &&
          args.p_input.revision === "1"))
    ) {
      adminWrites++;
      return send(locationID);
    }
    return send({}, 400);
  }
  if (req.url === "/rest/v1/rpc/begin_field_photo") {
    if (limited) return send({ code: "PT429" }, 429);
    ticket = crypto.randomUUID();
    return send(ticket);
  }
  if (req.url.startsWith("/rest/v1/submissions")) {
    if (req.method === "POST") {
      let body = "";
      for await (const c of req) body += c;
      const fields = JSON.parse(body);
      received =
        stored &&
        sealed &&
        fields.measured_accuracy_m === 7.5 &&
        fields.seasonal_basis === "suspected" &&
        fields.operational_status === "seasonal_unavailable" &&
        fields.potable_water_confirmed === false &&
        fields.free_without_purchase === true &&
        fields.latitude !== fields.measured_latitude &&
        !("status" in fields) &&
        !("submitted_by" in fields) &&
        fields.photo_paths.length === 1 &&
        fields.photo_paths[0].startsWith(profile.id + "/");
      return send(null, 201);
    }
    const params = new URL(req.url, "http://localhost").searchParams;
    if (params.get("status") === "eq.rejected")
      return send([
        {
          ...inspection,
          status: "rejected",
          volunteer_feedback: "Fixture correction instructions",
          reinspection_of: locationID,
        },
      ]);
    return send([]);
  }
  if (req.url.startsWith("/rest/v1/portal_roles?"))
    return send(role ? [{ role }] : []);
  if (req.url === "/auth/v1/logout?scope=local") {
    active = "";
    logoutCalls++;
    return send({}, 204);
  }
  send({}, 404);
});
mock.listen(0, "127.0.0.1");
await once(mock, "listening");
const origin = "http://127.0.0.1:32781";
const child = spawn(
  process.execPath,
  [
    "--require",
    "./tests/loopback-only.cjs",
    "node_modules/next/dist/bin/next",
    "start",
    "-H",
    "127.0.0.1",
    "-p",
    "32781",
  ],
  {
    windowsHide: true,
    stdio: "inherit",
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:" + mock.address().port,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
      SUPABASE_EVIDENCE_SECRET_KEY: secret,
      INDEXNOW_KEY: "a1".repeat(16),
      SUPABASE_INVITATION_SECRET_KEY: invitationKey,
      SUPABASE_COMMUNITY_SECRET_KEY: communityKey,
      ARWATER_INTAKE_TOKEN: intakeToken,
      NEXT_TELEMETRY_DISABLED: "1",
      ARWATER_TEST_ORIGIN: "http://127.0.0.1:" + mock.address().port,
    },
  },
);
let browser;
try {
  await expect
    .poll(
      async () => {
        if (child.exitCode !== null) return false;
        try {
          return (await fetch(origin + "/api/locations")).ok && publicReads > 0;
        } catch {
          return false;
        }
      },
      { timeout: 12000 },
    )
    .toBe(true);
  browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 360, height: 780 },
  });
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:)/, (route) =>
    route.abort(),
  );
  const page = await context.newPage();
  const visit = async (path, expected) => {
    await page.goto(path);
    await expect(page).toHaveURL(origin + expected);
  };
  const signIn = async (password = "local-test-only") => {
    await page.getByLabel("Email address").fill("test@example.invalid");
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
  };
  if (process.argv.includes("--isolated-suite")) {
    publicFixture = "transition";
    const legacyResponse = await fetch(origin + "/api/locations");
    expect(legacyResponse.headers.get("cache-control")).toContain("no-store");
    expect((await legacyResponse.json()).map((s) => s.id)).toEqual(["1"]);
    const v2 = await (await fetch(origin + "/api/v2/locations")).json();
    expect(v2).toHaveLength(6);
    expect(
      v2.filter((s) => s.classification === "available").map((s) => s.id),
    ).toEqual(["1"]);
    expect(v2.find((s) => s.id === "3").nonpotable).toBe(true);
    publicFixture = true;
    expect(await (await fetch(origin + "/api/locations")).json()).toEqual([]);
    const infrastructure = await (
      await fetch(origin + "/api/v2/locations")
    ).json();
    expect(infrastructure[0].classification).toBe("broken");
    const { crawl } = await import("./crawl.mjs");
    await crawl(browser, origin, locationID, (value) => {
      publicFixture = value;
    });
    const { distribution } = await import("./distribution.mjs");
    await distribution(browser, origin, locationID, () => {
      publicFixture = false;
    });
  }
  const { registration } = await import("./signup.mjs");
  await registration(page, origin, applicant.email, sample, photoId);
  expect(visibleImage).toBe(false);
  expect(signup && resend).toBe(true);
  expect(signupLanguages).toEqual(["en", "es"]);
  expect(resendLanguage).toBe("es");
  expect(loginLanguages).toEqual(["en"]);
  expect(profile.user_metadata.role).toBe("admin"); // No impact on volunteer access.

  active = "";
  await context.clearCookies();
  await page.evaluate(() => localStorage.removeItem("fs-water-language"));
  for (const lang of ["es", "en"]) {
    profile.user_metadata.language = lang;
    await page.goto("/login/password?type=recovery&lang=" + lang);
    await expect(page.getByLabel("Language / Idioma")).toHaveValue(lang);
    await page.locator("details summary").click();
    await page.locator('details input[type="email"]').fill(applicant.email);
    await page
      .getByRole("button", {
        name: lang === "es" ? "Enviar código" : "Send code",
        exact: true,
      })
      .click();
    await page.waitForURL("**/login/password?status=sent");
  }
  expect(recoveryLanguages).toEqual(["es", "en"]);
  await visit("/volunteer/apply", "/volunteer/apply");
  await page.getByLabel("Preferred name").fill(applicant.preferred);
  await page.getByLabel("Email", { exact: true }).fill(applicant.email);
  await page.getByLabel(/Why would/).fill("Isolated application");
  await page.getByRole("checkbox").check();
  expect((await page.content()).includes(intakeToken)).toBe(false);
  await page.waitForTimeout(1600);
  await page.getByLabel("Language / Idioma").selectOption("es");
  await page.getByRole("button", { name: "Enviar solicitud" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "FSSP revisa" }),
  ).toBeVisible();
  expect(applied).toBe(true);
  expect(applicationLanguage).toBe("es");
  await page.getByLabel("Language / Idioma").selectOption("en");
  expect(await page.content()).not.toContain(applicant.email);
  for (const status of ["done", "failed"]) {
    await page.goto("/login/password?type=invite");
    await page
      .locator("form")
      .first()
      .getByLabel("Email", { exact: true })
      .fill(applicant.email);
    await page.getByLabel("Email code").fill("123456");
    await page.getByLabel("New password").fill("local-test-only");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page).toHaveURL(origin + "/login/password?status=" + status);
  }
  await visit("/admin", "/login");
  expect((await page.request.get(photoURL)).status()).toBe(404);
  await visit("/volunteer", "/login");
  await visit("/volunteer/collect", "/login");
  await visit("/volunteer/submissions", "/login");
  for (const path of [
    "/admin/applications",
    "/admin/program",
    "/admin/service",
    "/volunteer/service",
    "/volunteer/onboarding",
    "/volunteer/profile",
    "/volunteer/leaderboard",
    "/volunteer/fieldwork",
    "/admin/engagement",
  ])
    await visit(path, "/login");
  const blocked = async () => {
    for (const path of [
      "/api/field",
      "/api/field/photo",
      "/api/profile/image",
    ]) {
      const response = await page.request.post(path, {
        headers: {
          Origin: origin,
          "X-Field-Request": "inspection",
          "X-Field-User": profile.id,
        },
        data: "{}",
      });
      expect(response.status()).toBe(403);
    }
  };
  await blocked();
  // Hold the response so even a fast local server exercises the pending state.
  let resumeLogin;
  const loginGate = new Promise((resolve) => {
    resumeLogin = resolve;
  });
  await page.route(
    "**/login",
    async (route) => {
      await loginGate;
      await route.continue();
    },
    { times: 1 },
  );
  await signIn("invalid");
  try {
    await expect(
      page.getByRole("button", { name: "Signing in…" }),
    ).toBeDisabled();
  } finally {
    resumeLogin();
  }
  await expect(page).toHaveURL(origin + "/login?status=failed");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  await expect(page.getByText(/Sign-in failed/)).toBeVisible();
  await page.reload();
  await signIn();
  await expect(page).toHaveURL(origin + "/volunteer");
  await expect(page.getByText(/Latest · Community Builder/)).toBeVisible();
  for (const path of [
    "/volunteer/profile",
    "/volunteer/leaderboard?period=week",
    "/volunteer/fieldwork",
  ]) {
    await visit(path, path);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (path.includes("leaderboard"))
      await expect(page.getByText("Isolated (you)")).toBeVisible();
    if (path.includes("profile")) {
      await page.getByRole("button", { name: "Save profile" }).click();
      await expect(page.getByText("Profile saved.")).toBeVisible();
    }
  }
  await visit("/admin/manage", "/volunteer");
  await visit("/admin/engagement", "/volunteer");
  await visit("/admin/applications", "/volunteer");
  await visit(
    "/volunteer/leaderboard?period=month",
    "/volunteer/leaderboard?period=month",
  );
  await expect(page.getByText("Fixture", { exact: true })).toBeVisible();
  await expect(page.getByText("FinalSample", { exact: true })).toBeVisible();
  await expect(page.getByText("Current standings")).toBeVisible();
  const privateCsv = await (
    await page.request.get("/volunteer/service/export")
  ).text();
  expect(privateCsv).toContain("'=2+2,");
  expect(privateCsv).toContain("'@sample,");
  expect(privateCsv).not.toContain("PRIVATE");
  await visit("/volunteer/service", "/volunteer/service");
  await expect(page.getByText("Log service")).toBeVisible();
  expect(
    (await page.request.get("/volunteer/service/export")).headers()[
      "cache-control"
    ],
  ).toContain("no-store");
  const cookie = (await page.context().cookies()).find(
    (c) => c.name === "__Host-fssp-session",
  );
  expect(cookie.httpOnly && cookie.secure && cookie.sameSite === "Lax").toBe(
    true,
  );
  await visit("/admin", "/volunteer");
  await visit("/admin/inspection/" + inspectionID, "/volunteer");
  expect((await page.request.get(photoURL)).status()).toBe(404);
  expect(adminReads).toBe(0);
  const uploadProbe = (data) =>
    page.request.post("/api/field/photo", {
      headers: {
        Origin: origin,
        "Content-Type": "image/jpeg",
        "X-Field-Request": "inspection",
        "X-Field-User": profile.id,
      },
      data,
    });
  expect((await uploadProbe(Buffer.from("invalid"))).status()).toBe(422);
  limited = true;
  expect((await uploadProbe(sample)).status()).toBe(429);
  limited = false;
  expect(uploadAttempts).toBe(0);
  // Simulated device and opaque form tokens. No real location, account or persisted row.
  await page.context().grantPermissions(["geolocation"]);
  await page
    .context()
    .setGeolocation({ latitude: 35.375, longitude: -94.4205, accuracy: 7.5 });
  await page.route("https://tile.openstreetmap.org/**", (route) =>
    route.fulfill({ contentType: "image/jpeg", body: sample }),
  );
  await visit("/volunteer/collect", "/volunteer/collect");
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).click({ timeout: 5000 });
  await expect(page.getByLabel("Source type")).toHaveValue("");
  await expect(page.locator("select[name=kind] option").first()).toBeDisabled();
  await page.getByLabel("Source type").selectOption("business");
  await expect(page.locator("option[value=suspected]")).toHaveCount(0);
  await expect(page.getByText(/representative confirmed/)).toBeVisible();
  await page.getByLabel("Source type").selectOption("fountain");
  await button("Capture GPS");
  await expect(page.getByText(/Accuracy ±7.5/)).toBeVisible();
  await button("Measure again");
  await expect(page.getByText("Measure again")).toBeVisible();
  const marker = page.locator('[aria-label^="Site pin"]');
  await expect(marker).toBeVisible();
  await marker.press("ArrowUp");
  await button("Reset pin to GPS");
  await expect(marker).toBeVisible();
  await marker.press("ArrowDown");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  for (const name of [
    "name",
    "address",
    "access_instructions",
    "operating_hours",
    "accessibility",
  ])
    await page.locator('[name="' + name + '"]').fill(crypto.randomUUID());
  await page.getByLabel("Choose from device").setInputFiles({
    name: "image.jpg",
    mimeType: "image/jpeg",
    buffer: sample,
  });
  const condition = page.locator('[name="operational_status"]');
  const quality = page.locator('[name="potable_water_confirmed"]');
  await expect(quality).toHaveValue("");
  await expect(condition).toHaveValue("");
  await expect(condition.locator("option").first()).toBeDisabled();
  await button("Submit for review");
  await expect(
    page.getByText("Choose a water finding.", { exact: true }),
  ).toBeVisible();
  await condition.selectOption("broken");
  await expect(
    page.getByRole("textbox", { name: /Evidence of malfunction/ }),
  ).toBeVisible();
  await condition.selectOption("suspected");
  await quality.selectOption("unknown");
  await page.locator("select[name=free_without_purchase]").selectOption("yes");
  await page
    .locator("textarea[name=inspection_notes]")
    .fill("Isolated cold weather observation");
  await expect(page.locator(".visit-summary")).toContainText(
    "Suspected seasonal closure",
  );
  await expect(page.getByText("5 of 5 sections complete")).toBeVisible();
  await button("Submit for review");
  await expect(page.getByText(/Photo upload failed/)).toBeVisible();
  await expect(condition).toHaveValue("suspected");
  await expect(page.locator("textarea[name=inspection_notes]")).toHaveValue(
    "Isolated cold weather observation",
  );
  await button("Submit for review");
  await expect(page).toHaveURL(origin + "/volunteer/submissions?saved=yes");
  expect(received).toBe(true);
  await page.getByRole("link", { name: "Rejected", exact: true }).click();
  await page.locator(".field details summary").click();
  await expect(page.getByText("Fixture correction instructions")).toBeVisible();
  await expect(
    page.getByText("Reinspect this location on site"),
  ).toHaveAttribute("href", new RegExp(locationID));
  console.log(
    "Passed private field guards, mobile GPS, adjustable pin, upload failure, retry and inspection request.",
  );
  const before = publicReads;
  await visit("/", "/");
  await expect(page.getByText("No locations listed")).toBeVisible();
  // Wait for the asynchronous snapshot before reloading with a mock response.
  if (process.argv.includes("--isolated-suite"))
    await expect(page.locator(".installation")).toContainText(
      "Public directory saved for offline use.",
    );
  expect(publicReads).toBeGreaterThan(before);
  await page.route(
    "**/api/v2/locations",
    (r) =>
      r.fulfill({
        json: [
          {
            id: locationID,
            kind: "fountain",
            name: "Isolated record",
            address: "TEST ONLY",
            directions: "TEST ACCESS",
            fieldVerified: true,
            freeWithoutPurchase: true,
            potableWaterConfirmed: true,
            nonpotable: false,
            seasonalConfirmed: false,
            operationalStatus: "working",
            classification: "available",
            coordinates: [0, 0],
            verifiedAt: inspection.created_at,
            dueAt: new Date(Date.now() + 86400000).toISOString(),
          },
        ],
      }),
    { times: 1 },
  );
  await page.reload();
  await page.locator(".site-row").click();
  await expect(page.getByText("TEST ACCESS", { exact: false })).toBeVisible();
  const link = page.getByRole("link", { name: /Walking directions/ });
  await expect(link).toHaveAttribute(
    "href",
    "https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=0,0",
  );
  await page.getByText("Report an issue").click();
  await button("Send report");
  await expect(page.getByText(/report is awaiting review/)).toBeVisible();
  role = null;
  await blocked();
  await visit("/volunteer/submissions", "/login");
  await visit("/volunteer", "/login");
  await signIn();
  await expect(page).toHaveURL(origin + "/login?status=failed");
  await expect(page.getByText(/Sign-in failed/)).toBeVisible();
  await page.reload();
  role = "admin";
  await signIn();
  await expect(page).toHaveURL(origin + "/admin");
  await visit("/admin/manage", "/admin/manage");
  await page.getByRole("link", { name: "Next", exact: true }).click();
  await expect(page.getByText("Page 2 of 2")).toBeVisible();
  await page.getByRole("searchbox").fill("absent");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("0 results")).toBeVisible();
  await page.getByRole("link", { name: "Accounts" }).click();
  await expect(
    page.locator("summary").filter({ hasText: "Sample" }),
  ).toBeVisible();
  await page.getByText("Profile storage and cleanup").click();
  await expect(page.getByText(/4 of 1024 slots/)).toBeVisible();
  await page.locator("summary").filter({ hasText: "Sample" }).click();
  await page.getByRole("link", { name: "View inspections" }).click();
  await expect(page.getByText(/History fixture/)).toBeVisible();
  await visit("/admin/engagement", "/admin/engagement");
  for (const route of [
    "/admin/program",
    "/admin/service",
    "/admin/applications",
  ]) {
    await visit(route, route);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await page.locator(".program summary").first().click();
  await page.getByLabel("Private note or reason").fill("Fixture invitation");
  await page.getByRole("button", { name: "Send invitation" }).click();
  await page.waitForURL(/applications\?status=/);
  await expect(page.getByText(/Email requested/)).toBeVisible();
  expect(sent).toBe(1);
  expect(inviteLanguages).toEqual(["es"]);
  expect(delivered).toBe(true);
  expect(await page.content()).not.toContain(invitationKey);
  const csv = await page.request.get("/admin/engagement/export");
  expect(await csv.text()).toContain("Recorded infrastructure,0");
  await visit("/admin", "/admin");
  await expect(
    page.getByRole("heading", { name: "Water access overview" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.route("https://tile.openstreetmap.org/**", (route) =>
    route.fulfill({ contentType: "image/jpeg", body: sample }),
  );
  let resumeReview;
  const reviewGate = new Promise((resolve) => {
    resumeReview = resolve;
  });
  await page.route(
    "**/admin/inspection/*",
    async (route) => {
      await reviewGate;
      await route.continue();
    },
    { times: 1 },
  );
  // Start observing before Chrome begins waiting for the next document.
  const feedback = page.evaluate(
    () =>
      new Promise((resolve) => {
        const observer = new MutationObserver(() => {
          const indicator = document.querySelector(".navigation-feedback");
          if (indicator?.getBoundingClientRect().height) {
            observer.disconnect();
            resolve(indicator.textContent);
          }
        });
        observer.observe(document.body, { childList: true, subtree: true });
        setTimeout(() => resolve(null), 5000);
      }),
  );
  const opening = page.locator(".queue-row").click();
  try {
    expect(await feedback).toBe("Loading page…");
  } finally {
    resumeReview();
    await opening;
  }
  await expect(page.getByText("Loading page…")).toHaveCount(0);
  await expect(page.locator(".board img")).toHaveJSProperty("naturalWidth", 30);
  const response = await page.request.get(photoURL);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect((await page.request.get(photoURL.replace(/1$/, "2"))).status()).toBe(
    404,
  );
  expect((await page.content()).includes(ticket + ".jpg")).toBe(false);
  expect((await page.content()).includes(secret)).toBe(false);
  await expect(page.locator(".maplibregl-marker")).toHaveCount(3);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.locator(".photo-zoom").click();
  await expect(page.locator(".photo-zoom")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(page.locator(".classification-preview")).toContainText(
    "Unconfirmed",
  );
  await page.locator("[name=seasonal_confirmed]").check();
  await expect(page.locator("[name=seasonal_evidence]")).toHaveJSProperty(
    "required",
    true,
  );
  await page.locator("[name=seasonal_evidence]").fill("Isolated notice");
  await page.locator('[name="public_access"]').check();
  await page.locator('[name="access_evidence"]').fill("Test only");
  await expect(page.locator(".classification-preview")).toContainText(
    "Seasonally unavailable",
  );
  await page.locator("[name=seasonal_confirmed]").uncheck();
  await page.locator("[name=action]").selectOption("reject");
  await expect(page.locator("[name=feedback]")).toHaveJSProperty(
    "required",
    true,
  );
  await expect(page.locator("[name=intent]")).toHaveJSProperty(
    "required",
    true,
  );
  await page.locator("[name=action]").selectOption("approve");
  await page.locator('[name="method"]').fill("Isolated measurement");
  await page.locator('[name="notes"]').fill("Isolated browser test");
  await page.locator('[name="geography"]').fill("Isolated boundary test");
  await page.locator('[name="confirmed"]').check();
  await page.locator('[name="potability"]').selectOption("unknown");
  await page.locator('[name="public_access"]').check();
  await page.locator('[name="access_evidence"]').fill("Isolated test evidence");
  await button("Approve and publish");
  await expect(page).toHaveURL(
    origin + "/admin/location/" + locationID + "?done=approve",
  );
  expect(adminWrites).toBe(1);
  await expect(page.locator('[name="days"]')).toHaveAttribute("max", "90");
  await page.locator("select[name=action]").selectOption("suspend");
  await expect(page.locator("[name=intent]")).toHaveJSProperty(
    "required",
    true,
  );
  await page.getByText("Start a new field reinspection").click();
  await expect(
    page.getByRole("heading", { name: "Field reinspection" }),
  ).toBeVisible();
  await expect(page.getByLabel("Source type")).toBeDisabled();
  await page.goto("/admin/inspection/" + inspectionID);
  await expect(
    page.getByRole("button", { name: "Accept reinspection" }),
  ).toBeEnabled();
  await page.locator('[name="method"]').fill("Isolated measurement");
  await page.locator('[name="notes"]').fill("Test renewal");
  await page.locator('[name="geography"]').fill("Test area");
  await page.locator('[name="operational_status"]').selectOption("working");
  for (const field of ["potable", "free", "fresh_photo", "confirmed"]) {
    const checkbox = page.locator('[name="' + field + '"]');
    await expect(checkbox).not.toBeChecked();
    await checkbox.check();
  }
  await button("Accept reinspection");
  await expect(page).toHaveURL(
    origin + "/admin/location/" + locationID + "?done=reinspect",
  );
  expect(adminWrites).toBe(2);
  role = "volunteer";
  expect((await page.request.get(photoURL)).status()).toBe(404);
  await visit("/admin/location/" + locationID, "/volunteer");
  role = "admin";
  console.log(
    "Dashboard, session-only photo stream, mobile review, approval and demotion passed.",
  );
  await visit("/volunteer", "/volunteer");
  const other = await page.context().newPage();
  const protectedPage = await other.goto(origin + "/admin");
  expect(protectedPage.headers()["x-robots-tag"]).toContain("noindex");
  expect(protectedPage.headers()["cache-control"]).toContain("no-store");
  await expect(other.getByText("Water access overview")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(origin + "/login?status=out");
  await expect(other).toHaveURL(origin + "/login");
  await other.close();
  expect(active).toBe("");
  expect(logoutCalls).toBeGreaterThan(0);
  expect(
    (await page.context().cookies()).some((c) => c.name === cookie.name),
  ).toBe(false);
  await page.context().addCookies([cookie]);
  await visit("/admin", "/login");
  console.log(
    "Passed anonymous guards, failed login, role isolation, public map, revocation, admin access, secure cookies, logout and invalid sessions.",
  );
  if (process.argv.includes("--isolated-suite")) {
    role = null;
    eligible = true;
    await visit("/login", "/login");
    await signIn();
    await expect(page).toHaveURL(origin + "/volunteer/onboarding");
    await blocked();
    for (const value of ["permission", "measured", "private", "report"])
      await page.locator('input[value="' + value + '"]').check();
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Complete orientation" }).click();
    await expect(page).toHaveURL(origin + "/volunteer");
    expect(trained).toBe(true);
    console.log(
      "Application, invited onboarding, mock invitation and service access passed.",
    );
    const cached = await page.evaluate(async () => {
      const entries = [];
      for (const key of await caches.keys()) {
        for (const request of await (await caches.open(key)).keys()) {
          entries.push(new URL(request.url).pathname);
        }
      }
      return entries;
    });
    expect(cached).toContain("/offline.html");
    expect(cached).toContain("/offline-directory-v2.json");
    for (const path of cached)
      expect(path).toMatch(
        /^\/(offline\.(html|js|css)|manifest\.webmanifest|icons\/[a-z]+-\d+\.png|offline-directory-v2\.json)$/,
      );
    for (const script of ["tests/map.mjs", "tests/pwa.mjs", "tests/live.mjs"]) {
      const test = spawn(
        process.execPath,
        script === "tests/live.mjs"
          ? ["--require", "./tests/loopback-only.cjs", script]
          : [script],
        {
          windowsHide: true,
          stdio: "inherit",
          env: {
            ...process.env,
            BASE_URL: origin,
            ARWATER_TEST_ORIGIN: "http://127.0.0.1:" + mock.address().port,
            ISOLATED_MAP: "1",
            NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:" + mock.address().port,
            NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
            SUPABASE_EVIDENCE_SECRET_KEY: "",
          },
        },
      );
      const [status] = await once(test, "exit");
      expect(status).toBe(0);
    }
  }
} finally {
  await browser?.close();
  child.kill();
  mock.closeAllConnections();
  mock.close();
}
