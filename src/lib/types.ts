// Shared client-side types mirroring the OpenApply API.

export interface User {
  id: number;
  email: string;
  name: string;
  is_admin?: boolean;
  created_at: string;
}

export interface Profile {
  name: string;
  email: string;
  headline: string;
  phone: string;
  location: string;
  linkedin: string;
  website: string;
  years_experience: number;
  target_roles: string[];
  target_locations: string[];
  remote_only: boolean;
  min_salary: number;
  currency: string;
  skills: string[];
  summary: string;
}

export interface ProviderInfo {
  id: string;
  label: string;
  keyRequired: boolean;
  defaultBase: string;
  defaultModel: string;
  signupUrl: string;
  notes: string;
  ready?: boolean;
}

export interface AISettings {
  provider: string;
  model: string;
  baseUrl: string;
  hasKey: boolean;
  keySource: string;
  saved: { provider: string; model: string; baseUrl: string; hasKey: boolean };
  providers: ProviderInfo[];
  envProvider: string;
}

export interface ApiToken {
  id: number;
  name: string;
  prefix: string;
  created_at: string;
  last_used_at: string | null;
}

export interface MatchBreakdownItem {
  key: string;
  label: string;
  score: number;
  max: number;
  note: string;
}

export interface JobMatch {
  score: number;
  label: string;
  breakdown: MatchBreakdownItem[];
  matchedSkills: string[];
  missingSkills: string[];
}

export interface JobAppRef {
  id: number;
  status: ApplicationStatus;
}

export interface Job {
  id: number;
  source: string;
  sourceLabel: string;
  external_id?: string;
  title: string;
  company: string;
  companyLogo: string;
  location: string;
  remote: boolean;
  employmentType: string;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string;
  tags: string[];
  description: string;
  url: string;
  applyUrl: string;
  postedAt: string;
  fetchedAt?: string;
  match?: JobMatch;
  saved?: boolean;
  application?: JobAppRef | null;
}

export interface SourceStatus {
  lastRefresh: string;
  hasLive: boolean;
  providers: { id: string; label?: string; ok?: boolean; error?: string; offline?: boolean; count?: number }[];
  stored: Record<string, number>;
}

export interface JobsResponse {
  jobs: Job[];
  total: number;
  offset: number;
  limit: number;
  hasLive: boolean;
  sort: string;
  status: SourceStatus;
}

export interface JobDetailResponse {
  job: Job;
  suggestions: string[];
  status: SourceStatus;
}

export interface ResumeContact {
  fullName: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  website: string;
}

export interface ExperienceItem {
  id: string;
  title: string;
  company: string;
  location: string;
  start: string;
  end: string;
  current: boolean;
  bullets: string[];
}

export interface EducationItem {
  id: string;
  school: string;
  degree: string;
  field: string;
  start: string;
  end: string;
  details: string;
}

export interface ProjectItem {
  id: string;
  name: string;
  description: string;
  link: string;
}

export interface ResumeData {
  contact: ResumeContact;
  headline: string;
  summary: string;
  skills: string[];
  experience: ExperienceItem[];
  education: EducationItem[];
  projects: ProjectItem[];
  certifications: string[];
  languages: string[];
}

export interface ResumeMeta {
  id: number;
  title: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
  usedInApplications?: number;
}

export interface Resume extends ResumeMeta {
  data: ResumeData;
}

export interface AtsCheck {
  id: string;
  label: string;
  score: number;
  max: number;
  tip: string;
}

export interface AtsReport {
  score: number;
  grade: string;
  checks: AtsCheck[];
  advice: string[];
  wordCount: number;
  bulletCount: number;
  keywords: string[];
  matchedKeywords: string[];
  missingKeywords: string[];
  hasJobDescription: boolean;
  stats: { bulletCount: number; quantifiedBullets: number; strongVerbBullets: number; skillsCount: number };
}

export interface TailorResult {
  resume: Resume;
  method: string;
  model: string | null;
  changes: string[];
  matchedKeywords: string[];
  missingKeywords: string[];
  aiNote?: string;
  job: { id: number; title: string; company: string };
}

export interface CoverLetter {
  id: number;
  resumeId: number | null;
  jobId: number | null;
  title: string;
  tone: string;
  body: string;
  method: string;
  created_at: string;
  updated_at: string;
  job?: { id: number | null; title: string; company: string } | null;
}

export interface CoverLetterSummary {
  id: number;
  resume_id: number | null;
  job_id: number | null;
  title: string;
  tone: string;
  method: string;
  created_at: string;
  updated_at: string;
  snippet: string;
  job_title: string | null;
  job_company: string | null;
}

export interface LetterCheck {
  score: number;
  grade: string;
  checks: AtsCheck[];
  tips: string[];
  wordCount: number;
  keywordCoverage: number;
  keywords: string[];
  hasJobDescription: boolean;
}

export type ApplicationStatus = "ready" | "submitted" | "interview" | "offer" | "rejected" | "withdrawn";

export interface ApplicationListItem {
  id: number;
  jobId: number;
  resumeId: number | null;
  coverLetterId: number | null;
  status: ApplicationStatus;
  note: string;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  job: {
    id: number;
    title: string;
    company: string;
    companyLogo: string;
    location: string;
    remote: boolean;
    url: string;
    applyUrl: string;
    source: string;
    salaryMin: number | null;
    salaryMax: number | null;
    currency: string;
  };
  resume: { id: number; title: string } | null;
  coverLetter: { id: number; title: string } | null;
}

export interface ApplicationDetail {
  id: number;
  jobId: number;
  resumeId: number | null;
  coverLetterId: number | null;
  status: ApplicationStatus;
  note: string;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  job: {
    id: number;
    title: string;
    company: string;
    companyLogo: string;
    location: string;
    remote: boolean;
    salaryMin: number | null;
    salaryMax: number | null;
    currency: string;
    url: string;
    applyUrl: string;
    source: string;
  } | null;
  resume: { id: number; title: string; data: ResumeData } | null;
  coverLetter: { id: number; title: string; body: string; tone: string; method: string } | null;
}

export interface KitResult {
  existing: boolean;
  application: ApplicationDetail;
  changes?: string[];
  matchedKeywords?: string[];
  missingKeywords?: string[];
}

export interface AutoPrepareResult {
  created: { applicationId: number; jobId: number; title: string; company: string; matchScore: number }[];
  matchedCount: number;
  limit: number;
  minScore: number;
}

export interface DashboardData {
  profile: Profile;
  completeness: number;
  stats: {
    recommended: number;
    totalJobs: number;
    saved: number;
    resumes: number;
    coverLetters: number;
    interviewSessions: number;
    activeApplications: number;
    submitted: number;
    interviews: number;
    offers: number;
  };
  counts: Record<string, number>;
  ai: { configured: boolean; provider: string; model: string; label: string };
  recommended: Job[];
  recentApplications: ApplicationListItem[];
  sources: SourceStatus;
}

export interface InterviewQuestion {
  id: string;
  type: "behavioral" | "role" | "company" | string;
  text: string;
  hint: string;
}

export interface InterviewFeedback {
  overall: number;
  grade: string;
  criteria: { key: string; label: string; score: number; max: number }[];
  star: { situation: boolean; task: boolean; action: boolean; result: boolean };
  wordCount: number;
  strengths: string[];
  improvements: string[];
  summary: string;
  question?: string;
  method?: string;
  model?: string;
  answer?: string;
  at?: string;
}

export interface InterviewSession {
  id: number;
  role: string;
  jobId: number | null;
  difficulty: string;
  questions: InterviewQuestion[];
  answers: Record<string, InterviewFeedback>;
  createdAt: string;
  answered: number;
  questionCount: number;
  averageScore: number | null;
}

export interface InterviewSessionSummary {
  id: number;
  role: string;
  difficulty: string;
  createdAt: string;
  answered: number;
  questionCount: number;
  averageScore: number | null;
}

export interface FollowUpResult {
  subject: string;
  body: string;
  method: string;
  model?: string;
  fallbackReason?: string;
}

export interface HeadlineResult {
  headlines: string[];
  method: string;
  model?: string;
  fallbackReason?: string;
}

export interface BulletResult {
  improved: string;
  notes: string[];
  variants: string[];
  method: string;
  model?: string;
  fallbackReason?: string;
}

export interface StarOutline {
  S: string;
  T: string;
  A: string;
  R: string;
  question: string;
}
