import bcrypt from "bcryptjs";
import { config } from "./config.js";
import { query, runMigrations, closePool } from "./db.js";

async function upsertUser({ email, password, name, role }) {
  if (!password) {
    console.log(`Skipping seed for ${email} (${role}): password env var is empty.`);
    return;
  }
  const passwordHash = await bcrypt.hash(password, 10);
  await query(
    `INSERT INTO users (email, password_hash, name, role)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO UPDATE
       SET password_hash = EXCLUDED.password_hash,
           name = EXCLUDED.name,
           role = EXCLUDED.role`,
    [email.toLowerCase(), passwordHash, name, role]
  );
  console.log(`Seeded ${role}: ${email}`);
}

export async function seedDatabase() {
  await query(
    `INSERT INTO matches (id, title, status, team_a, team_b, batting_team, bowling_team, venue, overs_limit)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (id) DO NOTHING`,
    [
      "demo",
      "IND vs AUS — Live T20",
      "live",
      "India",
      "Australia",
      "India",
      "Australia",
      "Wankhede Stadium, Mumbai",
      20,
    ]
  );

  await upsertUser({
    email: config.adminEmail,
    password: config.adminPassword,
    name: "Match Admin",
    role: "admin",
  });

  await upsertUser({
    email: "fan@krikbuzz.local",
    password: config.fanPassword,
    name: "Demo Fan",
    role: "fan",
  });
}

const isDirectRun = process.argv[1] && process.argv[1].endsWith("seed.js");
if (isDirectRun) {
  try {
    await runMigrations();
    await seedDatabase();
    console.log("Seed complete.");
  } finally {
    await closePool();
  }
}
