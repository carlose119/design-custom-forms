import bcrypt from "bcrypt";
import {
  createDbClient,
  createAuthRepo,
  createResponseRepo,
  withOwner,
  asOwnerId,
} from "@repo/db";

const BCRYPT_COST = 12;
const SEED_EMAIL = "demo@forms.test";
const SEED_PASSWORD = "Demo12345";

async function main() {
  const db = createDbClient({
    host: process.env["DB_HOST"] ?? "127.0.0.1",
    port: Number(process.env["DB_PORT"] ?? 3306),
    user: process.env["DB_USER"] ?? "root",
    password: process.env["DB_PASSWORD"] ?? "",
    database: process.env["DB_NAME"] ?? "design_custom_forms",
  });

  const authRepo = createAuthRepo(db);

  let userId: string;
  const existingUser = await authRepo.findUserByEmail(SEED_EMAIL);
  if (existingUser) {
    userId = existingUser.id;
    console.log(`Seed user already exists (${SEED_EMAIL}) — reusing it.`);
  } else {
    const passwordHash = await bcrypt.hash(SEED_PASSWORD, BCRYPT_COST);
    const created = await authRepo.createUser({ email: SEED_EMAIL, passwordHash });
    await authRepo.confirmEmail(created.id);
    userId = created.id;
    console.log(`Created seed user ${SEED_EMAIL}`);
  }

  const ownerId = asOwnerId(userId);
  const { forms, fields } = withOwner(db, ownerId);
  const responseRepo = createResponseRepo(db);

  const existingForms = await forms.list();
  if (existingForms.length > 0) {
    console.log(`Seed user already owns ${existingForms.length} form(s) — skipping form seeding.`);
  } else {
    // ── Form 1: published, with sample responses ──────────────────────────
    const feedbackForm = await forms.create(ownerId, {
      title: "Customer Feedback",
      description: "Quick survey about our service.",
    });

    const nameField = await fields.create(ownerId, feedbackForm.id, {
      type: "text",
      label: "Full name",
      required: true,
      position: 0,
    });
    const emailField = await fields.create(ownerId, feedbackForm.id, {
      type: "email",
      label: "Email",
      required: true,
      position: 1,
    });
    const satisfactionField = await fields.create(ownerId, feedbackForm.id, {
      type: "radio",
      label: "Satisfaction",
      required: true,
      options: ["Very satisfied", "Satisfied", "Neutral", "Unsatisfied"],
      position: 2,
    });
    const commentsField = await fields.create(ownerId, feedbackForm.id, {
      type: "textarea",
      label: "Comments",
      required: false,
      position: 3,
    });

    const published = await forms.publish(ownerId, feedbackForm.id);
    console.log(`Published "${published.title}" at slug "${published.slug}"`);

    const snapshots = [nameField, emailField, satisfactionField, commentsField].map((f) => ({
      fieldId: f.id,
      fieldLabel: f.label,
      fieldPosition: f.position,
    }));

    const sampleAnswers = [
      [
        { fieldId: nameField.id, value: "Alice Johnson" },
        { fieldId: emailField.id, value: "alice@example.com" },
        { fieldId: satisfactionField.id, value: "Very satisfied" },
        { fieldId: commentsField.id, value: "Loved the onboarding flow!" },
      ],
      [
        { fieldId: nameField.id, value: "Bruno Silva" },
        { fieldId: emailField.id, value: "bruno@example.com" },
        { fieldId: satisfactionField.id, value: "Satisfied" },
        { fieldId: commentsField.id, value: "" },
      ],
      [
        { fieldId: nameField.id, value: "Carla Mendez" },
        { fieldId: emailField.id, value: "carla@example.com" },
        { fieldId: satisfactionField.id, value: "Neutral" },
        { fieldId: commentsField.id, value: "Could use a dark mode." },
      ],
    ];

    for (const answers of sampleAnswers) {
      await responseRepo.submit(feedbackForm.id, snapshots, answers);
    }
    console.log(`Inserted ${sampleAnswers.length} responses for "${published.title}"`);

    // ── Form 2: draft, no responses ────────────────────────────────────────
    const rsvpForm = await forms.create(ownerId, {
      title: "Event RSVP",
      description: "RSVP for the Q3 product launch event.",
    });
    await fields.create(ownerId, rsvpForm.id, {
      type: "text",
      label: "Full name",
      required: true,
      position: 0,
    });
    await fields.create(ownerId, rsvpForm.id, {
      type: "number",
      label: "Number of guests",
      required: true,
      position: 1,
    });
    await fields.create(ownerId, rsvpForm.id, {
      type: "checkbox",
      label: "Dietary restrictions",
      required: false,
      options: ["Vegetarian", "Vegan", "Gluten-free"],
      position: 2,
    });
    console.log(`Created draft form "${rsvpForm.title}"`);

    // ── Form 3: closed, kept for historical reference ─────────────────────
    const surveyForm = await forms.create(ownerId, {
      title: "2025 Product Survey",
      description: "Closed survey kept for historical reference.",
    });
    await fields.create(ownerId, surveyForm.id, {
      type: "text",
      label: "Suggestion",
      required: false,
      position: 0,
    });
    await forms.publish(ownerId, surveyForm.id);
    await forms.update(ownerId, surveyForm.id, {
      status: "closed",
      closedMessage: "This survey is no longer accepting responses.",
    });
    console.log(`Created closed form "${surveyForm.title}"`);
  }

  console.log("\nSeed complete.");
  console.log(`Login with: ${SEED_EMAIL} / ${SEED_PASSWORD}`);
}

main()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error("Seed failed:", err);
    process.exit(1);
  });
