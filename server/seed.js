// Demo account seeding: a realistic persona so the app is explorable in one click.
import { hashPassword } from "./auth.js";
import { ensureSamples } from "./jobs.js";
import { createKit } from "./kit.js";
import { nowISO } from "./util.js";

export const DEMO_EMAIL = "demo@openapply.local";
export const DEMO_PASSWORD = "demo1234";

const DEMO_RESUME = {
  contact: {
    fullName: "Alex Morgan",
    email: DEMO_EMAIL,
    phone: "+1 (555) 014-8821",
    location: "Austin, TX",
    linkedin: "linkedin.com/in/alexmorgan-demo",
    website: "alexmorgan.dev",
  },
  headline: "Senior Frontend Engineer",
  summary:
    "Senior frontend engineer with 7 years of experience building fast, accessible web applications in React, TypeScript and Next.js. Led design-system adoption across three product teams and improved Core Web Vitals for a SaaS platform used by 2M+ monthly users.",
  skills: [
    "React", "TypeScript", "Next.js", "Node.js", "GraphQL", "Tailwind CSS", "Design Systems",
    "Accessibility", "Testing", "JavaScript", "REST API", "Vite", "Storybook", "Performance Optimization",
  ],
  experience: [
    {
      id: "exp-1",
      title: "Senior Frontend Engineer",
      company: "Cloudline Software",
      location: "Remote",
      start: "2022",
      end: "",
      current: true,
      bullets: [
        "Led the migration of a 400-screen dashboard from legacy JavaScript to React and TypeScript, cutting page load time by 42%.",
        "Built a shared component library in Storybook adopted by 3 product teams, reducing new-feature UI build time by 30%.",
        "Improved Lighthouse accessibility scores from 71 to 98 across core workflows and mentored 4 engineers on testing practices.",
        "Partnered with product and design to ship an analytics workspace used by 2M+ monthly users.",
      ],
    },
    {
      id: "exp-2",
      title: "Frontend Engineer",
      company: "Nimbus Retail",
      location: "Austin, TX",
      start: "2019",
      end: "2022",
      current: false,
      bullets: [
        "Responsible for the checkout redesign that increased mobile conversion by 18% and reduced cart abandonment by 11%.",
        "Worked on GraphQL data fetching and caching improvements that cut redundant API calls by 35%.",
        "Helped build an automated accessibility test suite covering 120 key user flows.",
      ],
    },
    {
      id: "exp-3",
      title: "Junior Web Developer",
      company: "Brightpath Agency",
      location: "Austin, TX",
      start: "2017",
      end: "2019",
      current: false,
      bullets: [
        "Developed 20+ responsive marketing sites in HTML, CSS and JavaScript for healthcare and fintech clients.",
        "Automated deployment checks with Node.js scripts, saving the team about 6 hours per week.",
      ],
    },
  ],
  education: [
    { id: "edu-1", school: "University of Texas at Austin", degree: "B.S.", field: "Computer Science", start: "2013", end: "2017", details: "" },
  ],
  projects: [
    { id: "proj-1", name: "A11y Lighthouse", description: "Open-source CLI that audits React apps for accessibility regressions in CI.", link: "github.com/alexmorgan-demo/a11y-lighthouse" },
  ],
  certifications: ["AWS Certified Cloud Practitioner"],
  languages: ["English", "Spanish"],
};

const DEMO_PROFILE = {
  headline: "Senior Frontend Engineer",
  phone: "+1 (555) 014-8821",
  location: "Austin, TX",
  linkedin: "linkedin.com/in/alexmorgan-demo",
  website: "alexmorgan.dev",
  years_experience: 7,
  target_roles: ["Senior Frontend Engineer", "Frontend Engineer", "Full Stack Engineer"],
  target_locations: ["Remote", "Austin, TX"],
  remote_only: 1,
  min_salary: 120000,
  currency: "USD",
  skills: DEMO_RESUME.skills,
  summary: DEMO_RESUME.summary,
};

export async function createUserWithDefaults(db, { name, email, password, roleHint = "" }) {
  const now = nowISO();
  const emailLower = email.trim().toLowerCase();
  const ins = await db
    .prepare("INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)")
    .run(emailLower, name.trim(), hashPassword(password), now);
  const userId = Number(ins.lastInsertRowid);

  await db.prepare(
    `INSERT INTO profiles (user_id, headline, phone, location, linkedin, website, years_experience, target_roles, target_locations, remote_only, min_salary, currency, skills, summary, updated_at)
     VALUES (?, '', '', '', '', '', 0, ?, '[]', 0, 0, 'USD', '[]', '', ?)`
  ).run(userId, JSON.stringify(roleHint ? [roleHint] : []), now);

  const data = {
    contact: { fullName: name.trim(), email: emailLower, phone: "", location: "", linkedin: "", website: "" },
    headline: roleHint || "",
    summary: "",
    skills: [],
    experience: [{ id: "exp-1", title: "", company: "", location: "", start: "", end: "", current: false, bullets: [""] }],
    education: [{ id: "edu-1", school: "", degree: "", field: "", start: "", end: "", details: "" }],
    projects: [],
    certifications: [],
    languages: [],
  };
  await db.prepare("INSERT INTO resumes (user_id, title, is_default, data, created_at, updated_at) VALUES (?, 'My Resume', 1, ?, ?, ?)").run(
    userId,
    JSON.stringify(data),
    now,
    now
  );
  await db.prepare("INSERT INTO settings (user_id, ai_provider, ai_model, ai_api_key, ai_base_url, updated_at) VALUES (?, '', '', '', '', ?)").run(userId, now);
  return { id: userId, email: emailLower, name: name.trim(), created_at: now };
}

export async function ensureDemoUser(db) {
  const existing = await db.prepare("SELECT * FROM users WHERE email = ?").get(DEMO_EMAIL);
  if (existing) return { user: { id: existing.id, email: existing.email, name: existing.name, created_at: existing.created_at }, created: false };
  const now = nowISO();
  let user;
  try {
    user = await createUserWithDefaults(db, { name: "Alex Morgan", email: DEMO_EMAIL, password: DEMO_PASSWORD });
  } catch (err) {
    // Two concurrent "Try the demo" clicks on a fresh database: the loser
    // re-reads the account the winner just created.
    const winner = await db.prepare("SELECT * FROM users WHERE email = ?").get(DEMO_EMAIL);
    if (winner) return { user: { id: winner.id, email: winner.email, name: winner.name, created_at: winner.created_at }, created: false };
    throw err;
  }
  const p = DEMO_PROFILE;
  await db.prepare(
    `UPDATE profiles SET headline=?, phone=?, location=?, linkedin=?, website=?, years_experience=?, target_roles=?, target_locations=?, remote_only=?, min_salary=?, currency=?, skills=?, summary=?, updated_at=? WHERE user_id=?`
  ).run(p.headline, p.phone, p.location, p.linkedin, p.website, p.years_experience, JSON.stringify(p.target_roles), JSON.stringify(p.target_locations), p.remote_only, p.min_salary, p.currency, JSON.stringify(p.skills), p.summary, now, user.id);
  await db.prepare("UPDATE resumes SET title='Senior Frontend Engineer — Master', is_default=1, data=?, updated_at=? WHERE user_id=?").run(JSON.stringify(DEMO_RESUME), now, user.id);

  await ensureSamples(db);
  const findSample = async (ext) => (await db.prepare("SELECT id FROM jobs WHERE source='sample' AND external_id=?").get(ext))?.id;
  const jobFrontend = await findSample("sample-frontend-engineer");
  const jobDevops = await findSample("sample-devops");
  const jobBackend = await findSample("sample-backend-engineer");
  const jobMl = await findSample("sample-ml-engineer");
  if (jobFrontend) {
    const kit = await createKit(db, user.id, jobFrontend);
    await db.prepare("UPDATE applications SET status='submitted', note=?, submitted_at=?, updated_at=? WHERE id=?").run(
      "Referred by Maya. Follow up with the hiring manager on Friday.", now, now, kit.application.id
    );
  }
  if (jobDevops) await createKit(db, user.id, jobDevops);
  for (const jid of [jobBackend, jobMl].filter(Boolean)) {
    await db.prepare("INSERT OR IGNORE INTO saved_jobs (user_id, job_id, created_at) VALUES (?, ?, ?)").run(user.id, jid, now);
  }
  return { user, created: true };
}
