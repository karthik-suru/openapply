// HR Agent: Analyzes a resume against a job description and generates
// a tailored resume + ATS score + actionable suggestions.
// Pure deterministic logic - no API keys required. Self-contained.

import { buildLatex } from "./latex-builder.js";

/**
 * Analyze a resume text against a job description.
 * Returns ATS score, matched/missing keywords, skill gaps, suggestions, and fit percentage.
 */
export function analyzeResume(resumeText, jobDescription) {
  if (!resumeText || !jobDescription) {
    throw new Error("Both resumeText and jobDescription are required");
  }

  // 1. Compute ATS score using deterministic rule-based scoring (0-100)
  const scoreResult = computeAtsScore(resumeText, jobDescription);

  // 2. Generate tailor suggestions
  const suggestions = computeTailorSuggestions(resumeText, jobDescription);

  // 3. Identify missing critical keywords from resume vs JD
  const missingKeywords = extractMissingKeywords(resumeText, jobDescription);

  // 4. Identify skill gaps (JD skills not present in resume)
  const skillGaps = identifySkillGaps(resumeText, jobDescription);

  // 5. Suggest missing sections
  const missingSections = checkMissingSections(resumeText, jobDescription);

  // 6. Generate tailored bullet points from resume that match JD
  const tailoredBullets = generateTailoredBullets(resumeText, jobDescription);

  return {
    overallScore: scoreResult.overallScore,
    breakdown: scoreResult.breakdown,
    matchedKeywords: scoreResult.matchedKeywords,
    missingKeywords: missingKeywords.slice(0, 20),
    skillGaps,
    missingSections,
    suggestions: suggestions.slice(0, 10),
    tailoredBullets: tailoredBullets.slice(0, 8),
    platformEstimates: scoreResult.platformEstimates || {},
    fitPercent: scoreResult.overallScore, // already 0-100
    recommendations: generateRecommendations(scoreResult, skillGaps, missingSections),
  };
}

/**
 * Deterministic ATS score: 0-100 based on keyword overlap, skills, experience, formatting.
 * Weights: keywordMatch=30, skills=20, experience=25, formatting=15, education=10
 */
function computeAtsScore(resumeText, jobDescription) {
  const resumeLower = (resumeText || "").toLowerCase();
  const jdLower = (jobDescription || "").toLowerCase();

  // 1. Keyword match (30% weight): Jaccard-style overlap
  const jdWords = jdLower
    .replace(/[^a-z0-9\s]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !["the", "and", "for", "are", "but", "not", "with"].includes(w));

  const resumeWords = resumeLower
    .replace(/[^a-z0-9\s]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3);

  const matchingWords = resumeWords.filter((w) => jdWords.includes(w));
  const matchRate = jdWords.length > 0 ? matchingWords.length / jdWords.length : 0;
  // Score contributes up to 30 points
  const keywordMatchScore = Math.round(matchRate * 30);

  // 2. Skill overlap (20% weight): regex-based skill detection
  const jdSkillPatterns = jdLower.match(/\b(React|TypeScript|Python|Java|AWS|Docker|Kubernetes|Git|SQL|PostgreSQL|MongoDB|Redis|Linux|Agile|Scrum|Figma|Tailwind|Node\.js|Express|Next\.js)\b/gi) || [];
  const resumeSkillPatterns = resumeLower.match(/\b(React|TypeScript|Python|Java|AWS|Docker|Kubernetes|Git|SQL|PostgreSQL|MongoDB|Redis|Linux|Agile|Scrum|Figma|Tailwind|Node\.js|Express|Next\.js)\b/gi) || [];

  let matchedSkills = 0;
  for (const jdSkill of jdSkillPatterns) {
    if (resumeSkillPatterns.some((rs) => rs.toLowerCase() === jdSkill.toLowerCase())) {
      matchedSkills++;
    }
  }
  const totalJDSkills = jdSkillPatterns.length;
  // Score contributes up to 20 points: (matched / total) * 20
  const skillScore = totalJDSkills > 0 ? Math.round((matchedSkills / totalJDSkills) * 20) : 20;

  // 3. Experience quality (25% weight)
  const hasQuantified = resumeText.match(/[\\d]+%|[\\d]+\\+?\\s*(increase|decrease|improve|reduce|save|grow)/i);
  const resumeBullets = (resumeText.match(/\\d+[\\.\\s]\\s*[A-Za-z][^\\.]{10,}/g) || []).length;
  // Score contributes up to 25 points
  const expScore = hasQuantified
    ? Math.min(25, 15 + Math.min(10, Math.floor(resumeBullets / 3) * 2))
    : Math.max(0, Math.min(25, 15 - 5));

  // 4. Formatting score (15% weight)
  let formattingScore = 15; // max contribution
  if (!resumeText.match(/\\bEXPERIENCE\\b/i) && !resumeText.match(/\\bExperience\\b/i)) {
    formattingScore -= 5;
  }
  if (!resumeText.match(/\\bSKILLS\\b/i) && !resumeText.match(/\\bSkills\\b/i)) {
    formattingScore -= 5;
  }
  const finalFormattingScore = Math.max(0, formattingScore);

  // 5. Education base score (10% weight)
  const eduScore = 10; // base contribution
  const finalEduScore = eduScore;

  // Overall weighted score (sum of all dimension contributions = 100 max)
  const overallScore = Math.min(
    100,
    keywordMatchScore + skillScore + expScore + finalFormattingScore + finalEduScore
  );

  const breakdown = {
    keywordMatch: keywordMatchScore,
    skills: skillScore,
    experience: expScore,
    formatting: finalFormattingScore,
    education: finalEduScore,
  };

  const platformEstimates = {
    greenhouse: Math.round(overallScore * 0.95),
    lever: Math.round(overallScore * 1.0),
    workday: Math.round(overallScore * 0.9),
    greenhous: Math.round(overallScore * 0.98),
    ashby: Math.round(overallScore * 1.02),
    indeed: Math.round(overallScore * 0.85),
  };

  return { overallScore, breakdown, matchedKeywords: matchingWords.slice(0, 10), missingKeywords: [], suggestions: [], platformEstimates };
}

/**
 * Generate tailor suggestions based on resume vs JD analysis.
 */
function computeTailorSuggestions(resumeText, jobDescription) {
  const suggestions = [];

  if (!resumeText.match(/[\\d]+%|[\\d]+\\+?\\s*(increase|decrease|improve)/i)) {
    suggestions.push("Add quantified achievements with numbers and percentages");
  }
  if (!resumeText.match(/\\bEXPERIENCE\\b/i)) {
    suggestions.push("Add an experience section with bullet points");
  }
  if (!resumeText.match(/\\bSKILLS\\b/i)) {
    suggestions.push("Add a skills section with relevant technical competencies");
  }

  // Missing skills from JD
  const jdSkills = (jobDescription || "")
    .toLowerCase()
    .match(/\b(react|typescript|python|java|aws|docker|kubernetes|git|sql|postgresql|mongodb|redis|linux|agile|scrum|figma|tailwind|node\.js|express|next\.js)\b/gi) || [];
  const resumeLower = (resumeText || "").toLowerCase();
  const resumeSkills = (resumeLower.match(/\b(react|typescript|python|java|aws|docker|kubernetes|git|sql|postgresql|mongodb|redis|linux|agile|scrum|figma|tailwind|node\.js|express|next\.js)\b/gi) || []).map((s) => s.toLowerCase());
  const missingSkills = jdSkills.filter((s) => !resumeSkills.includes(s.toLowerCase()));

  if (missingSkills.length > 0) {
    suggestions.push(`Include these ${missingSkills.length} skills from the posting: ${missingSkills.slice(0, 5).join(", ")}`);
  }

  // Section checks
  const sectionChecks = {
    experience: !!resumeText.match(/\\bEXPERIENCE\\b|\\bExperience\\b/i),
    skills: !!resumeText.match(/\\bSKILLS\\b|\\bSkills\\b/i),
    education: !!resumeText.match(/\\bEDUCATION\\b|\\bEducation\\b/i),
  };
  const missingSections = Object.entries(sectionChecks)
    .filter(([, has]) => !has)
    .map(([name]) => name);
  if (missingSections.length > 0) {
    suggestions.push(`Add missing sections: ${missingSections.join(", ")}`);
  }

  return suggestions;
}

/**
 * Extract missing keywords from resume compared to job description.
 */
function extractMissingKeywords(resumeText, jobDescription) {
  if (!resumeText || !jobDescription) return [];

  const jdTerms = new Set(
    (jobDescription || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 3)
  );

  const resumeTerms = new Set(
    (resumeText || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 3)
  );

  return [...jdTerms].filter((t) => !resumeTerms.has(t));
}

/**
 * Identify skill gaps: JD skills not found in resume.
 */
function identifySkillGaps(resumeText, jobDescription) {
  if (!resumeText || !jobDescription) return [];

  const jdSkills = (jobDescription || "")
    .toLowerCase()
    .match(/\b(react|typescript|python|java|aws|docker|kubernetes|git|sql|postgresql|mongodb|redis|linux|agile|scrum|figma|tailwind|node\.js|express|next\.js|python|java|c\+\+|c#|go|rust)\b/gi) || [];

  const resumeSkills = (resumeText || "")
    .toLowerCase()
    .match(/\b(react|typescript|python|java|aws|docker|kubernetes|git|sql|postgresql|mongodb|redis|linux|agile|scrum|figma|tailwind|node\.js|express|next\.js|python|java|c\+\+|c#|go|rust)\b/gi) || [];

  // Return JD skills not found in resume (case-insensitive)
  return jdSkills.filter(
    (jdSkill) => !resumeSkills.some((rs) => rs.toLowerCase() === jdSkill.toLowerCase())
  ).map((s) => s.replace(/\\b/gi, ""));
}

/**
 * Check missing sections
 */
function checkMissingSections(resumeText, jobDescription) {
  const checks = {
    experience: !!resumeText.match(/\\bEXPERIENCE\\b|\\bExperience\\b/i),
    skills: !!resumeText.match(/\\bSKILLS\\b|\\bSkills\\b/i),
    education: !!resumeText.match(/\\bEDUCATION\\b|\\bEducation\\b/i),
    projects: !!resumeText.match(/\\bPROJECTS\\b|\\bProjects\\b/i),
  };

  const missing = Object.entries(checks)
    .filter(([, has]) => !has)
    .map(([name]) => name);

  return missing.length > 0 ? missing : ["none detected"];
}

/**
 * Generate tailored bullet points from resume that match JD keywords.
 */
function generateTailoredBullets(resumeText, jobDescription) {
  const bullets = [];

  if (!resumeText) return bullets;

  const jdLower = (jobDescription || "").toLowerCase();

  // Extract action-oriented phrases from resume that relate to JD
  const resumeBullets = (resumeText.match(/\\d+[\\.\\s]\\s*[A-Za-z][^\\.]{10,}/g) || []).slice(0, 10);

  for (const bullet of resumeBullets) {
    const lowerBullet = bullet.toLowerCase();
    // Check if this bullet has relevance to JD
    const jdKeywordsInBullet = ["react", "typescript", "python", "java", "aws", "docker", "kubernetes", "lead", "manage", "build", "design", "improve", "increase", "reduce"].filter((kw) => lowerBullet.includes(kw));

    if (jdKeywordsInBullet.length >= 1) {
      bullets.push(bullet.trim());
    }
  }

  return bullets;
}

/**
 * Generate recommendations based on analysis results.
 */
function generateRecommendations(scoreResult, skillGaps, missingSections) {
  const recommendations = [];
  const score = scoreResult.overallScore;

  if (score >= 80) {
    recommendations.push("Excellent match! This resume is well-tailored for this position.");
  } else if (score >= 60) {
    recommendations.push("Good foundation - add a few key terms from the job description to improve fit.");
  } else if (score >= 40) {
    recommendations.push("Significant tailoring needed - focus on adding missing skills and keywords from the posting.");
  } else {
    recommendations.push("Major rework required - consider rewriting this resume heavily based on the job description.");
  }

  if (skillGaps.length > 0) {
    recommendations.push(`Consider highlighting these skills: ${skillGaps.slice(0, 5).join(", ")}`);
  }

  if (missingSections.includes("experience")) {
    recommendations.push("Add a detailed experience section with quantified achievements.");
  }
  if (missingSections.includes("skills")) {
    recommendations.push("Add a dedicated skills section with relevant technical competencies.");
  }

  return recommendations;
}

/**
 * Create a tailored resume PDF from JSON resume data and job description insights.
 * @param {Object} resumeData - Resume JSON with contact, experience, skills, etc.
 * @param {string} jobDescription - The job description text to tailor against.
 * @returns {Object} { latex, analysis }
 */
export function createTailoredResume(resumeData, jobDescription) {
  if (!resumeData) {
    throw new Error("Resume data is required");
  }

  // 1. Analyze the existing resume against the JD
  const resumeText = resumeData.contact
    ? `${resumeData.contact.fullName || ""} ${resumeData.summary || ""}`
    : "";

  const analysis = analyzeResume(resumeText, jobDescription || "");

  // 2. Build LaTeX with enhancements based on analysis
  const latexResult = buildLatex({
    ...resumeData,
    // Inject analysis-based improvements
    skills: addMissingSkills(resumeData.skills || [], analysis.skillGaps),
    experience: enhanceExperiencePoints(resumeData.experience || [], analysis.tailoredBullets),
  });

  return {
    latex: latexResult.latex,
    analysis,
    compileNotes: latexResult.compileNotes,
  };
}

/**
 * Add missing skills from analysis to the resume skill list.
 */
function addMissingSkills(existingSkills, skillGaps) {
  if (!skillGaps || skillGaps.length === 0) return existingSkills || [];
  const combined = [...new Set([...(existingSkills || []), ...skillGaps])];
  return combined.slice(0, 30); // Cap at 30 skills
}

/**
 * Enhance experience points with JD-relevant bullet points.
 */
function enhanceExperiencePoints(experience, tailoredBullets) {
  if (!experience || experience.length === 0) return experience;

  // If we have tailored bullets, prepend them to first experience entry
  if (tailoredBullets && tailoredBullets.length > 0) {
    experience[0].bullets = (tailoredBullets.slice(0, 3).map((b) => "• " + b) || []).concat(
      (experience[0].bullets || []).map((b) => "• " + b)
    );
  }

  return experience;
}

/**
 * Get a ready-to-compile .tex string for a given resume JSON data.
 * @param {Object} resumeData - Resume JSON object
 * @returns {string} LaTeX source text
 */
export function getResumeTex(resumeData) {
  return buildLatex(resumeData).latex;
}
