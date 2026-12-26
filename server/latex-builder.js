// Deterministic LaTeX resume builder: converts JSON resume data into a compilable .tex file.
// Uses a clean, ATS-friendly single-column layout. No external dependencies.
// Generates a PDF via wkhtmltopdf or can be compiled locally with pdflatex.

const DEFAULT_PACKAGES = [
  "\\documentclass[11pt,a4paper]{article}",
  "\\usepackage[utf8]{inputenc}",
  "\\usepackage[margin=0.75in]{geometry}",
  "\\usepackage{hyperref}",
  "\\hypersetup{pdfauthor={}, pdftitle={}, colorlinks=false}",
  "\\usepackage{enumitem}",
  "\\setlist{itemsep=2pt, topsep=4pt, partopsep=0pt, parsep=2pt}",
  "\\usepackage{titlesec}",
  "\\titlespacing*{\\section}{0pt}{6pt}{4pt}",
  "\\titlespacing*{\\subsection}{0pt}{4pt}{3pt}",
  "\\usepackage{longtable}",
  "\\usepackage{array}",
  "\\newcolumntype[1]{m}[1]{>{\\raggedright\\arraybackslash}m{#1}}",
  "\\usepackage{helvet}",
  "\\usepackage{sectsty}",
  "\\sectionfont{\\Large\\bfseries\\color{black}}",
].join("\n");

const DEFAULT_COMMANDS = [
  "\\name{}\\renewcommand{\\thefootnote}{\\alph{footnote}}",
  "\\begin{document}",
  "\\thispagestyle{empty}",
  "\\begin{center}",
  "\\rule{0.8\textwidth}{1.5pt}\\rule{0.8\textwidth}{0.25pt}",
  "\\Huge\\textbf{\\NAME}",
  "\\rule{0.8\textwidth}{0.75pt}\\end{center}",
  "\\vspace{0.5cm}",
].join("\n");

// Skill categories for intelligent sectioning
const SKILL_CATEGORIES = {
  programming: ["javascript", "typescript", "python", "java", "go", "rust", "c++", "c", "c#", "ruby", "php", "swift", "kotlin", "dart", "elixir", "perl", "bash", "shell"],
  web: ["react", "react native", "next.js", "vue", "nuxt", "angular", "svelte", "node.js", "express", "nestjs", "django", "flask", "fastapi", "spring boot", "rails", "laravel", ".net", "flutter", "android", "ios", "swiftui", "jetpack compose"],
  data: ["machine learning", "deep learning", "nlp", "llm", "rag", "prompt engineering", "langchain", "pytorch", "tensorflow", "scikit-learn", "pandas", "numpy", "spark", "hadoop", "kafka", "airflow", "dbt", "snowflake", "databricks", "bigquery", "redshift", "postgresql", "mysql", "mongodb", "redis", "elasticsearch"],
  devops: ["webpack", "vite", "git", "docker", "kubernetes", "jenkins", "ci/cd", "github actions", "gitlab ci", "circleci", "aws", "gcp", "azure", "terraform", "ansible", "helm"],
  design: ["figma", "storybook", "tailwind css", "sass", "graphql", "solidity", "rest api", "microservices", "websockets", "accessibility", "responsive design"],
};

function categorizeSkill(term) {
  const lower = term.toLowerCase();
  for (const [category, skills] of Object.entries(SKILL_CATEGORIES)) {
    if (skills.some((s) => s === lower || lower.includes(s) || s.includes(lower))) {
      return category;
    }
  }
  return "other";
}

// Convert a date string like "June 2020 - Present" or "2020 - 2022" into LaTeX format
function formatLatexDate(start, end) {
  if (!start) return "";
  if (end && end.toLowerCase() === "present") end = "";
  // Try to parse common date formats
  const parseMonthYear = (s) => {
    const m = s.match(/([A-Za-z]+)\s+(\d{4})/);
    if (m) return { month: m[1], year: m[2] };
    return null;
  };
  const startData = parseMonthYear(start);
  const endData = end ? parseMonthYear(end) : null;
  if (startData) {
    if (endData) {
      return `${startData.month} ${startData.year} -- ${endData.month} ${endData.year}`;
    }
    return `${startData.month} ${startData.year} -- Present`;
  }
  // Fallback: just return as-is
  return start;
}

// Main LaTeX builder
export function buildLatex(resumeData) {
  if (!resumeData || !resumeData.contact) {
    throw new Error("Resume data with contact information is required");
  }

  const name = resumeData.contact.fullName || resumeData.contact.name || "Your Name";
  const email = resumeData.contact.email || "";
  const phone = resumeData.contact.phone || "";
  const location = resumeData.contact.location || "";
  const linkedin = resumeData.contact.linkedin || "";
  const website = resumeData.contact.website || "";
  const headline = resumeData.headline || "";
  const summary = resumeData.summary || "";
  const skills = resumeData.skills || [];
  const experience = resumeData.experience || [];
  const education = resumeData.education || [];

  // Build skill sections grouped by category
  const skillSections = {};
  for (const skill of skills) {
    const category = categorizeSkill(skill);
    if (!skillSections[category]) skillSections[category] = [];
    skillSections[category].push(skill);
  }

  // Format experience entries
  const experienceSections = experience.map((exp, i) => {
    const title = exp.title || "";
    const company = exp.company || "";
    const location = exp.location || "";
    const startDate = formatLatexDate(exp.startDate);
    const endDate = exp.endDate ? formatLatexDate(exp.endDate) : "Present";
    const bullets = (exp.bullets || []).map((b) => `\\bullet ${b}`).join("\n");
    return `\\subsection*{${title}}
\\begin{tabular}{@{}m{3cm}m{7cm}@{}}
\\textbf{${company}} & ${location} \\
${startDate} -- ${endDate}
\\end{tabular}
${bullets ? "\\begin{itemize}" : ""}
${bullets || ""}
${bullets ? "\\end{itemize}" : ""}`;
  }).join("\n\\vspace{0.5cm}\\newpage\\n");

  // Format education entries
  const educationSections = education.map((edu, i) => {
    const degree = edu.degree || "";
    const institution = edu.institution || "";
    const gradDate = formatLatexDate(edu.graduationDate);
    const gpa = edu.gpa ? `\\textbf{GPA:} ${edu.gpa}` : "";
    return `\\subsection*{${degree}}
\\begin{tabular}{@{}m{3cm}m{7cm}@{}}
\\textbf{${institution}} & ${location || ""} \\
${gradDate || ""}
\\end{tabular}
${gpa || ""}`;
  }).join("\n\\vspace{0.5cm}\\newpage\\n");

  // Build skill list by category
  const skillLists = Object.entries(skillSections).map(([category, skills]) => {
    const items = skills.map((s) => "\\item " + s).join("\n");
    return `\\section*{{${category === "other" ? "Skills" : category.replace(/}/g, "").replace(/^/g, "")}}}
\\begin{itemize}
${items}
\\end{itemize}`;
  }).join("\n\\vspace{0.3cm}");

  // Assemble the full LaTeX document
  const latex = `${DEFAULT_PACKAGES}\\n${DEFAULT_COMMANDS}\\n
\\section*{Contact}
\\begin{itemize}
\\item Email: ${email}
\\item Phone: ${phone}
\\item Location: ${location}
${linkedin ? "\\item LinkedIn: \\href{${linkedin}}}{${linkedin}}" : ""}
${website ? "\\item Website: \\href{${website}}}{${website}}" : ""}
\\end{itemize}
${headline ? "\\section*{${headline}}" : ""}
${summary ? "\\section*{Professional Summary}\\begin{quote}${summary}\\end{quote}" : ""}
${skillLists}
${experienceSections}
${educationSections}
\\end{document}`;

  return {
    latex,
    // Estimate compile time and provide instructions
    compileNotes: {
      commands: {
        pdflatex: `pdflatex resume.tex`,
        wkhtmltopdf: `wkhtmltopdf --enable-javascript --load-error-handling ignore resume.tex resume.pdf`,
      },
      expectedOutput: "resume.pdf (A4, 2 pages typical)",
    },
  };
}

// Generate a downloadable .tex file content
export function getTexFileContent(resumeData) {
  const result = buildLatex(resumeData);
  return result.latex;
}

// Quick start template for a software engineer
export function getSoftwareEngineerTemplate() {
  return `${DEFAULT_PACKAGES}\n
\\begin{document}\n
\\thispagestyle{empty}\n
\\begin{center}\n
\\rule{0.8\textwidth}{1.5pt}\\rule{0.8\textwidth}{0.25pt}\n
\\Huge\\textbf{Software Engineer}\n
\\rule{0.8\textwidth}{0.75pt}\n
\\end{center}\n
\\vspace{0.5cm}\n
\\section*{Contact}\n
\\begin{itemize}\n
\\item Email: \\texttt{email@example.com}\n
\\item Phone: +1-(555) 123-4567\n
\\item Location: City, State\n
\\item LinkedIn: \\href{https://linkedin.com/in/username}{linkedin.com/in/username}\n
\\item GitHub: \\href{https://github.com/username}{github.com/username}\n
\\end{itemize}\n
\\section*{Professional Summary}\n
\\begin{quote}\n
Hardworking software engineer with experience building scalable web applications\\\\using modern JavaScript technologies. Skilled in React, TypeScript, and\\\\Node.js services. Committed to writing clean, maintainable code and delivering\\\\high-quality products on time.\n
\\end{quote}\n
\\section*{Skills}\n
\\begin{itemize}\n
\\item Programming: JavaScript, TypeScript, Python\n
\\item Web: React, Next.js, Node.js, Express\n
\\item Tools: Git, Docker, Linux\n
\\end{itemize}\n
\\section*{Experience}\n
\\subsection*{Senior Software Engineer, Company Name}\n
\\begin{tabular}{@{}m{3cm}m{7cm}@{}}\n
\\textbf{Company Name} & City, State\n
\\textit{June 2020 -- Present}\n
\\end{tabular}\n
\\begin{itemize}\n
\\item Led development of a microservices architecture serving 100K+ daily users\n
\\item Improved API response time by 40% through optimization\n
\\item Implemented CI/CD pipeline reducing deployment time from 30 min to 2 min\n
\\end{itemize}\n
\\vspace{0.5cm}\n
\\subsection*{Software Engineer, Company Name}\n
\\begin{tabular}{@{}m{3cm}m{7cm}@{}}\n
\\textbf{Company Name} & City, State\n
\\textit{January 2018 -- May 2020}\n
\\end{tabular}\n
\\begin{itemize}\n
\\item Designed and implemented REST APIs used by mobile applications\n
\\item Collaborated with cross-functional teams on feature delivery\n
\\item Mentored junior developers on best practices\n
\\end{itemize}\n
\\section*{Education}\n
\\subsection{Bachelor of Science in Computer Science}\n
\\begin{tabular}{@{}m{3cm}m{7cm}@{}}\n
\\textbf{University Name} & City, State\n
\\textit{September 2014 -- June 2018}\n
\\end{tabular}\n
\\begin{itemize}\n
\\item GPA: 3.8/4.0\n
\\item Relevant Coursework: Algorithms, Data Structures, Machine Learning\n
\\end{itemize}\n
\\section*{Skills}\n
\\begin{itemize}\n
\\item Languages: JavaScript, TypeScript, Python, SQL\n
\\item Frameworks: React, Next.js, Node.js, Express\n
\\item Tools: Git, Docker, AWS\n
\\end{itemize}\n
\\end{document}`;
}
