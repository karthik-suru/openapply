// Interview practice and small career tools (deterministic local versions).
import { ACTION_VERBS, extractKeywords, WEAK_REWRITES } from "./resume.js";
import { clamp } from "./util.js";

function q(id, type, text, hint) {
  return { id, type, text, hint };
}

export function generateQuestionsLocal({ role, job = null, difficulty = "standard", skills = [] }) {
  const roleName = String(role || job?.title || "the").trim();
  const company = job?.company ? String(job.company).trim() : "";
  const jd = `${job?.title || ""} ${(job?.tags || []).join(" ")} ${job?.description || ""} ${skills.join(" ")}`;
  const keywords = extractKeywords(jd, 12).map((k) => k.term);
  const skillFocus = keywords.filter((k) => !roleName.toLowerCase().includes(k.toLowerCase())).slice(0, 4);
  const specific = skillFocus.length ? skillFocus : keywords.slice(0, 3);

  const list = [
    q("q1", "behavioral", `Tell me about yourself and why you are interested in the ${roleName} role.`, "Keep it to 60–90 seconds: present role, two relevant wins, why this role now."),
    q("q2", "behavioral", "Walk me through a project you are proud of. What was your specific contribution and what was the outcome?", "Use STAR. Spend most of your answer on the Action and Result, with a number if possible."),
    q("q3", "behavioral", "Describe a time you had to juggle competing priorities or a tight deadline. How did you decide what to do first?", "Name the trade-off, the criteria you used, and the result."),
    q("q4", "behavioral", "Tell me about a disagreement with a teammate or stakeholder. How did you resolve it and what did you learn?", "Show curiosity and data-orientation, not blame. End with the outcome."),
    q("q5", "behavioral", "Describe a mistake or failure and what you changed afterward.", "Own it briefly, then focus on the fix and the habit you changed."),
  ];
  let i = 6;
  for (const kw of specific.slice(0, 3)) {
    list.push(
      q(`q${i++}`, "role", `Describe a real situation where you used ${kw} to solve a problem. What did you do and what was the result?`, `Be concrete: name the project, your exact actions with ${kw}, and the measurable outcome.`),
      q(`q${i++}`, "role", `What trade-offs or common pitfalls do you watch for when working with ${kw}?`, "Show depth: mention quality vs speed, edge cases, and how you validate your work.")
    );
  }
  if (company) {
    list.push(q(`q${i++}`, "company", `Why ${company}? What about the product, customers or mission stands out to you?`, `Connect one specific thing about ${company} to your own experience and goals.`));
  }
  list.push(q(`q${i++}`, "role", `Looking at the ${roleName} job description, what do you expect to be the hardest part of the role, and how would you prepare for it?`, "Show self-awareness and a concrete 30-60-90 day plan."));

  let count = 8;
  if (difficulty === "starter") count = 6;
  if (difficulty === "senior") {
    count = 10;
    list.push(q(`q${i++}`, "role", `How would you raise the bar for ${skillFocus[0] || "quality"} across a team, not just in your own work?`, "Talk about standards, mentoring, reviews, metrics and follow-through."));
  }
  return list.slice(0, count);
}

const STAR_PATTERNS = {
  situation: /\b(when|while|during|at (my|the|our)|in my (role|previous|last)|last (year|quarter|month)|the (project|team|client|company)|we were|our team|context|background)\b/i,
  task: /\b(goal|objective|needed to|had to|asked to|responsible|challenge|problem|target|mandate|task|my job|tasked)\b/i,
  action: /\b(i (led|built|created|designed|implemented|developed|analyzed|coordinated|organized|proposed|wrote|ran|set up|launched|managed|negotiated|prioritized|automated|migrated|partnered|worked|decided|introduced|redesigned|tested|spoke)|first,|then,|next,|finally,|so i|my approach|i started by)\b/i,
  result: /\b(result|outcome|as a result|impact|increased|reduced|improved|saved|delivered|achieved|grew|cut|boosted|led to|which (helped|allowed|meant)|learned|afterward|consequently)\b/i,
};

export function evaluateAnswerLocal(question, answer) {
  const raw = String(answer || "").trim();
  const words = raw.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const lower = raw.toLowerCase();
  const hasNumber = /\d/.test(raw);
  const hasPercentOrMoney = /(\d+\s*%|\$\s*\d|\d+\s*(percent|x|times|hours|days|users|customers|requests|ms))/.test(lower);
  const fillerCount = (lower.match(/\b(um+|uh+|like,|you know|basically|stuff|things like that|kind of|sort of)\b/g) || []).length;

  const situationHit = STAR_PATTERNS.situation.test(raw);
  const taskHit = STAR_PATTERNS.task.test(raw);
  const actionHit = STAR_PATTERNS.action.test(raw);
  const resultHit = STAR_PATTERNS.result.test(raw);

  let lengthScore = 0;
  if (wordCount >= 70 && wordCount <= 260) lengthScore = 10;
  else if (wordCount >= 45 && wordCount <= 340) lengthScore = 7;
  else if (wordCount >= 20) lengthScore = 4;
  else lengthScore = 2;

  const clarity = clamp(lengthScore - Math.min(4, fillerCount) - (wordCount > 0 && wordCount < 25 ? 2 : 0), 0, 10);
  const situation = clamp((situationHit ? 6 : 1) + (wordCount >= 35 ? 2 : 0) + (/\b(project|team|client|company|role|quarter)\b/i.test(raw) ? 2 : 0), 0, 10);
  const task = clamp((taskHit ? 6 : 1) + (/\b(i|my|we|our)\b/i.test(raw) ? 2 : 0) + (wordCount >= 40 ? 2 : 0), 0, 10);
  const action = clamp((actionHit ? 5 : 1) + Math.min(3, (lower.match(/\bi\s+[a-z]+ed\b/g) || []).length) + (/\b(first|then|next|finally|so i|because)\b/i.test(lower) ? 2 : 0), 0, 10);
  const result = clamp((resultHit ? 4 : 1) + (hasNumber ? 3 : 0) + (hasPercentOrMoney ? 3 : 0), 0, 10);

  const criteria = [
    { key: "situation", label: "Situation", score: situation, max: 10 },
    { key: "task", label: "Task", score: task, max: 10 },
    { key: "action", label: "Action", score: action, max: 10 },
    { key: "result", label: "Result", score: result, max: 10 },
    { key: "clarity", label: "Clarity & length", score: clarity, max: 10 },
  ];
  const overall = Math.round((criteria.reduce((n, c) => n + c.score, 0) / 50) * 100);

  const strengths = [];
  const improvements = [];
  if (situationHit) strengths.push("You set the scene clearly enough for the interviewer to follow.");
  else improvements.push("Open with a one-sentence Situation: where you were, what was at stake, and when.");
  if (taskHit) strengths.push("Your responsibility or goal came through.");
  else improvements.push("State your specific Task — what you were accountable for, not just what the team did.");
  if (action >= 7) strengths.push("Strong Action section with concrete steps you personally took.");
  else improvements.push("Spend most of the answer on Action. Use 'I' and name 2–3 specific steps you took.");
  if (hasNumber && resultHit) strengths.push("You backed up the outcome with evidence — that is what interviewers remember.");
  else improvements.push("Finish with a quantified Result (e.g., 'cut load time by 30%' or 'saved 6 hours a week'). Numbers make the story credible.");
  if (clarity >= 7) strengths.push("Good length and clarity for a spoken answer.");
  else if (wordCount < 45) improvements.push(`Your answer is only ${wordCount} words. Aim for 90–180 words (about 60–90 seconds spoken).`);
  else if (wordCount > 340) improvements.push("Trim the answer to about 150–200 words so the key result does not get lost.");
  if (fillerCount >= 2) improvements.push("Reduce filler words ('um', 'like', 'basically') — pause instead.");
  if (!strengths.length) strengths.push("You answered the question — now add structure and a concrete result to make it memorable.");

  const star = { situation: situationHit, task: taskHit, action: actionHit, result: resultHit };
  return {
    overall,
    grade: overall >= 80 ? "Hire-ready" : overall >= 65 ? "Strong" : overall >= 45 ? "Developing" : "Needs practice",
    criteria,
    star,
    wordCount,
    strengths,
    improvements: improvements.slice(0, 5),
    summary: overall >= 80
      ? "A confident, structured answer with evidence. Keep it this tight."
      : overall >= 60
        ? "A solid foundation. Tighten the structure and add a measurable result to stand out."
        : "You have the raw material — rebuild the answer around STAR and end with a number.",
    question: question?.text || "",
    method: "local",
  };
}

export function sampleAnswerLocal(question, resumeData) {
  const exp = (resumeData?.experience || []).find((e) => e.title || e.bullets?.length);
  const name = resumeData?.contact?.fullName || "";
  const role = exp?.title || resumeData?.headline || "my current role";
  const company = exp?.company || "my team";
  const bullet = (exp?.bullets || []).find((b) => /\d/.test(b)) || exp?.bullets?.[0] || "";
  const skills = (resumeData?.skills || []).slice(0, 3);
  const qText = String(question?.text || "").toLowerCase();

  let body;
  if (qText.includes("tell me about yourself")) {
    body = [
      `I'm a ${role}${company !== "my team" ? ` currently at ${company}` : ""}${skills.length ? `, with hands-on experience in ${skills.join(", ")}` : ""}.`,
      bullet ? `One result I'm proud of: ${bullet.replace(/^[A-Z]/, (c) => c.toLowerCase())}.` : "I focus on turning ambiguous problems into measurable outcomes.",
      `I'm interested in this role because it lines up with the work I do best and gives me a chance to take on more scope.`,
    ].join(" ");
  } else if (qText.includes("failure") || qText.includes("mistake")) {
    body = [
      `Situation: In my role as ${role}, a deliverable I owned slipped because I underestimated a dependency.`,
      `Task: I needed to recover the timeline and make sure the stakeholder was not blindsided.`,
      `Action: I flagged the risk immediately, broke the remaining work into smaller checkpoints, and set up a daily sync with the dependency owner. I also added a risk checklist to our planning process.`,
      `Result: We shipped [X days] later than planned instead of [Y], and the checklist prevented two similar slips the following quarter. The lesson I carry forward is to surface risks earlier and with a concrete mitigation.`,
    ].join(" ");
  } else if (qText.includes("disagreement") || qText.includes("conflict")) {
    body = [
      `Situation: On a project at ${company}, a stakeholder and I disagreed about [the approach/priority].`,
      `Task: I wanted to reach a decision that served the user and kept the project on track.`,
      `Action: I asked to hear their concerns in full, then we compared both options against our goals and data. I proposed a small test that would settle the question quickly.`,
      `Result: The test showed [outcome], we aligned on the chosen path, and we shipped on time. It reinforced for me that curiosity and evidence resolve most disagreements.`,
    ].join(" ");
  } else if (qText.includes("why") && qText.includes("company")) {
    body = `Three things drew me to this company: the product and the customers it serves, the stage you're at and the scope this ${role} role owns, and the chance to bring my experience in ${skills.join(", ") || "[your strengths]"} to a team that values it. I've followed [specific product/news], and I'd be excited to contribute to [specific goal].`;
  } else if (qText.includes("proud") || qText.includes("project") || qText.includes("time you used") || qText.includes("describe a real situation")) {
    body = [
      `Situation: At ${company}, I worked on [project] where [problem or goal].`,
      `Task: I was responsible for [specific scope].`,
      idx(bullet ? `Action: ${bullet}. I also [second concrete action] and kept [stakeholders] updated throughout.` : "Action: I broke the problem down, prioritized the highest-impact steps, and executed with [tools/skills]."),
      `Result: As a result, [quantified outcome], and the approach was reused for [follow-on].`,
    ].join(" ");
  } else {
    body = [
      `Situation: In my role as ${role} at ${company}, [describe the context in one sentence].`,
      `Task: I was asked to [goal or problem you owned].`,
      `Action: I [first step], then [second step], using ${skills.join(", ") || "[relevant skills]"}.`,
      `Result: The outcome was [quantified result], and I learned [brief reflection].`,
    ].join(" ");
  }
  return { text: body, note: "Fill the bracketed placeholders with your real details — never invent facts you cannot back up." };
}

function idx(s) {
  return s;
}

export function starOutlineLocal(question, resumeData) {
  const exp = (resumeData?.experience || []).find((e) => e.bullets?.length) || (resumeData?.experience || [])[0];
  const bullet = (exp?.bullets || []).find((b) => /\d/.test(b)) || exp?.bullets?.[0] || "[your achievement]";
  return {
    S: `When I was ${exp?.title ? `a ${exp.title}` : "in my previous role"}${exp?.company ? ` at ${exp.company}` : ""}, [context/challenge].`,
    T: `I was responsible for [your specific goal/target].`,
    A: `I ${bullet.replace(/^[A-Z]/, (c) => c.toLowerCase())}. I also [second step] and collaborated with [people].`,
    R: `As a result, [quantified outcome], which [impact on team/company].`,
    question: question?.text || "",
  };
}

// ---------- Local career tools ----------

export function followUpEmailLocal({ company = "the company", role = "the role", interviewer = "", type = "post_interview", notes = "" }) {
  const c = String(company).trim() || "the company";
  const r = String(role).trim() || "the role";
  const who = String(interviewer).trim();
  const noteLine = String(notes).trim() ? ` I especially enjoyed our conversation about ${String(notes).trim().replace(/[.!?]+$/, "")}.` : "";
  const greeting = who ? `Hi ${who.split(/\s+/)[0]},` : "Hello,";
  let subject, body;
  if (type === "post_apply") {
    subject = `Following up on ${r} application — [Your Name]`;
    body = `${greeting}\n\nI hope you're doing well. I wanted to follow up on my application for the ${r} position at ${c}, which I submitted on [date]. I'm very interested in the opportunity and would be glad to provide any additional information you need.\n\n${noteLine ? noteLine.trim() + "\n\n" : ""}Thank you for your time and consideration. I look forward to hearing about the next steps.\n\nBest regards,\n[Your Name]\n[Phone] · [Email] · [LinkedIn]`;
  } else if (type === "thank_you" || type === "post_interview") {
    subject = `Thank you — ${r} interview`;
    body = `${greeting}\n\nThank you for taking the time to speak with me about the ${r} role at ${c}. It was a pleasure to learn more about the team and the work ahead.${noteLine}\n\nOur conversation reinforced my enthusiasm for the role — particularly how [specific responsibility or challenge discussed] connects to what I've done in [relevant experience]. I'm confident I could contribute quickly to [team goal].\n\nPlease let me know if I can provide any further details. I look forward to hearing about the next steps.\n\nBest regards,\n[Your Name]\n[Phone] · [Email] · [LinkedIn]`;
  } else if (type === "networking") {
    subject = `Quick question about ${r} at ${c}`;
    body = `${greeting}\n\nI came across your background in [area] and noticed you work at ${c}. I'm exploring ${r} opportunities${noteLine ? ` and was particularly interested in ${String(notes).trim()}` : ""}.\n\nWould you be open to a brief 15-minute chat in the next week or two? I'd love to hear how you got into the field and what you'd recommend for someone making a similar move. I'm happy to work around your schedule.\n\nThanks so much for considering it.\n\nBest,\n[Your Name]\n[Phone] · [Email] · [LinkedIn]`;
  } else {
    subject = `${r} at ${c} — checking in`;
    body = `${greeting}\n\nI hope you're well. I wanted to check in regarding the ${r} role at ${c}. I remain very interested and would welcome any update on timing or next steps.${noteLine}\n\nPlease let me know if there's anything else I can share to help with your decision.\n\nThank you for your time.\n\nBest regards,\n[Your Name]\n[Phone] · [Email] · [LinkedIn]`;
  }
  return { subject, body };
}

export function headlineSuggestionsLocal({ role = "Professional", skills = [], years = 0 }) {
  const r = String(role).trim() || "Professional";
  const sk = (Array.isArray(skills) ? skills : []).map((s) => String(s).trim()).filter(Boolean);
  const y = Number(years) || 0;
  const s1 = sk.slice(0, 3).join(" · ");
  const yPrefix = y >= 1 ? `${y}+ yrs` : "";
  return [
    `${r}${yPrefix ? ` | ${yPrefix} Experience` : ""}${sk.length ? ` | ${s1}` : ""}`,
    `${r} helping teams deliver measurable results${sk.length ? ` with ${sk.slice(0, 2).join(" & ")}` : ""}`,
    `Open to ${r} roles${sk.length ? ` · ${sk.slice(0, 4).join(" · ")}` : ""}`,
  ];
}

export function boostBulletLocal(input) {
  const raw = String(input || "").trim().replace(/^[•\-*–—\s]+/, "");
  const notes = [];
  if (!raw) return { improved: "", notes: ["Paste a resume bullet to improve it."], variants: [] };
  let improved = raw;
  for (const [pattern, replacement] of WEAK_REWRITES) {
    if (pattern.test(improved)) {
      improved = improved.replace(pattern, replacement);
      notes.push("Replaced a weak opening with a strong action verb.");
      break;
    }
  }
  if (!/^[A-Z]/.test(improved)) improved = improved.charAt(0).toUpperCase() + improved.slice(1);
  if (!/\d/.test(improved)) notes.push("Add a measurable result: how many, how much, how fast, or by what percent.");
  const firstWord = (improved.match(/^[A-Za-z-]+/) || [""])[0].toLowerCase();
  if (!ACTION_VERBS.has(firstWord)) notes.push("Start with a strong action verb (Led, Built, Delivered, Reduced, Grew, Automated).");
  if (improved.split(/\s+/).length > 30) notes.push("Trim the bullet to one or two lines (under ~28 words).");
  if (!notes.length) notes.push("This bullet is already strong: clear verb, concrete action, and measurable impact.");

  const variants = [];
  if (/\d/.test(improved)) {
    variants.push(improved.replace(/\.$/, "") + ", cutting turnaround time by [X]%.");
  } else {
    variants.push(improved.replace(/\.$/, "") + ", resulting in [quantified outcome].");
    variants.push(`Led [initiative] using [skills], achieving [X%] improvement in [metric].`);
  }
  return { improved, notes, variants };
}
